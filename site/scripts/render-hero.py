"""Abstract hero loop for the Tradyn landing page.

Dark glass probability bars, soft light, a few motes.
6 seconds, 24 fps, 1920x1080, EEVEE. The motion is a sine
that closes on itself, so the encoded clip loops without a jump.

Run:
  blender.exe --background --python site/scripts/render-hero.py
  blender.exe --background --python site/scripts/render-hero.py -- --preview
"""

from __future__ import annotations

import math
import shutil
import subprocess
import sys
import time
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parents[2]
FRAMES = 144
FPS = 24
WIDTH = 1920
HEIGHT = 1080
FRAME_DIR = ROOT / "tmp" / "hero-frames"
PREVIEW_PATH = ROOT / "tmp" / "hero-preview.png"
OUT_DIR = ROOT / "site" / "public" / "hero"
MAX_BYTES = 4 * 1024 * 1024

YES = (0.16, 0.85, 0.48)
NO = (0.92, 0.22, 0.16)
WARM = (1.0, 0.96, 0.90)


def parse_args() -> bool:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    return "--preview" in argv


def reset_scene() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = WIDTH
    scene.render.resolution_y = HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.fps = FPS
    scene.render.fps_base = 1
    scene.frame_start = 1
    scene.frame_end = FRAMES
    scene.render.film_transparent = False
    scene.render.use_motion_blur = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 15
    try:
        scene.view_settings.view_transform = "AgX"
    except TypeError:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.2
    scene.view_settings.gamma = 1.0

    eevee = scene.eevee
    eevee.taa_render_samples = 8
    eevee.use_raytracing = False
    eevee.use_shadows = True
    eevee.use_fast_gi = False
    eevee.use_volumetric_shadows = False
    if hasattr(eevee, "volumetric_samples"):
        eevee.volumetric_samples = 1
    if hasattr(eevee, "shadow_ray_count"):
        eevee.shadow_ray_count = 1
    scene.render.use_persistent_data = True
    return scene


def new_mesh(name: str, builder) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    builder(bm)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def cube(name: str) -> bpy.types.Object:
    return new_mesh(name, lambda bm: bmesh.ops.create_cube(bm, size=1.0))


def icosphere(name: str, radius: float) -> bpy.types.Object:
    return new_mesh(
        name,
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=radius),
    )


def plane(name: str, size: float) -> bpy.types.Object:
    return new_mesh(
        name,
        lambda bm: bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size),
    )


def set_input(node: bpy.types.Node, names: tuple[str, ...], value) -> None:
    for name in names:
        sock = node.inputs.get(name)
        if sock is not None:
            sock.default_value = value
            return


def principled(name: str) -> tuple[bpy.types.Material, bpy.types.Node]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    if node is None:
        raise RuntimeError(f"Principled BSDF missing on {name}")
    return mat, node


def glass_material(name: str, tint: tuple[float, float, float], emission: tuple[float, float, float]) -> bpy.types.Material:
    """Smoked glass: dark body, sharp coat, a little color in the volume fake."""
    mat, node = principled(name)
    set_input(node, ("Base Color",), (*tint, 1.0))
    set_input(node, ("Metallic",), 0.58)
    set_input(node, ("Roughness",), 0.14)
    set_input(node, ("IOR",), 1.5)
    set_input(node, ("Transmission Weight",), 0.72)
    set_input(node, ("Coat Weight",), 1.0)
    set_input(node, ("Coat Roughness",), 0.04)
    set_input(node, ("Coat IOR",), 1.45)
    set_input(node, ("Specular IOR Level",), 1.0)
    set_input(node, ("Emission Color",), (*emission, 1.0))
    set_input(node, ("Emission Strength",), 0.05)
    return mat


def core_material(name: str, color: tuple[float, float, float]) -> bpy.types.Material:
    mat, node = principled(name)
    set_input(node, ("Base Color",), (*color, 1.0))
    set_input(node, ("Roughness",), 0.45)
    set_input(node, ("Emission Color",), (*color, 1.0))
    set_input(node, ("Emission Strength",), 1.4)
    return mat


def flat_material(name: str, color: tuple[float, float, float], roughness: float, metallic: float = 0.0) -> bpy.types.Material:
    mat, node = principled(name)
    set_input(node, ("Base Color",), (*color, 1.0))
    set_input(node, ("Roughness",), roughness)
    set_input(node, ("Metallic",), metallic)
    set_input(node, ("Specular IOR Level",), 0.25)
    return mat


def mote_material(name: str, color: tuple[float, float, float], strength: float) -> bpy.types.Material:
    mat, node = principled(name)
    set_input(node, ("Base Color",), (*color, 1.0))
    set_input(node, ("Emission Color",), (*color, 1.0))
    set_input(node, ("Emission Strength",), strength)
    set_input(node, ("Roughness",), 0.2)
    return mat


class Channel:
    def __init__(self, obj: bpy.types.Object, path: str, index: int, fn):
        self.obj = obj
        self.path = path
        self.index = index
        self.fn = fn

    def apply(self, frame: int, insert: bool) -> None:
        value = self.fn(frame)
        if self.path == "location":
            self.obj.location[self.index] = value
        elif self.path == "scale":
            self.obj.scale[self.index] = value
        elif self.path == "rotation_euler":
            self.obj.rotation_euler[self.index] = value
        else:
            raise RuntimeError(self.path)
        if insert:
            self.obj.keyframe_insert(data_path=self.path, index=self.index, frame=frame)


def wave(frame: int, phase: float) -> float:
    return math.sin(2.0 * math.pi * (frame - 1) / FRAMES + phase)


def add_light(scene: bpy.types.Scene, name: str, location: tuple[float, float, float], energy: float, size: float, color: tuple[float, float, float], target: bpy.types.Object) -> None:
    light = bpy.data.lights.new(name, "AREA")
    light.energy = energy
    light.size = size
    light.color = color
    obj = bpy.data.objects.new(name, light)
    obj.location = location
    scene.collection.objects.link(obj)
    constraint = obj.constraints.new(type="TRACK_TO")
    constraint.target = target
    constraint.track_axis = "TRACK_NEGATIVE_Z"
    constraint.up_axis = "UP_Y"


def build(scene: bpy.types.Scene) -> list[Channel]:
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    if background is not None:
        set_input(background, ("Color",), (0.012, 0.013, 0.016, 1.0))
        set_input(background, ("Strength",), 0.35)

    target = bpy.data.objects.new("Look", None)
    target.empty_display_type = "PLAIN_AXES"
    target.location = (0.35, 0.1, 1.15)
    scene.collection.objects.link(target)

    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 42
    cam_data.clip_start = 0.1
    cam_data.clip_end = 80
    camera = bpy.data.objects.new("Camera", cam_data)
    camera.location = (5.4, -7.6, 3.05)
    scene.collection.objects.link(camera)
    scene.camera = camera
    track = camera.constraints.new(type="TRACK_TO")
    track.target = target
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"

    channels: list[Channel] = [
        Channel(camera, "location", 0, lambda f: 5.4 + 0.18 * wave(f, 0.4)),
        Channel(camera, "location", 1, lambda f: -7.6 + 0.12 * wave(f, 1.1)),
        Channel(camera, "location", 2, lambda f: 3.05 + 0.06 * wave(f, 2.0)),
    ]

    rig = bpy.data.objects.new("Rig", None)
    rig.empty_display_type = "PLAIN_AXES"
    scene.collection.objects.link(rig)
    channels.append(Channel(rig, "rotation_euler", 2, lambda f: 0.03 * wave(f, 0.2)))

    floor = plane("Floor", 16.0)
    floor.location = (0.6, 0.4, 0.0)
    floor.data.materials.append(flat_material("FloorMat", (0.018, 0.019, 0.022), 0.42, 0.12))

    cove = plane("Cove", 14.0)
    cove.location = (0.8, 5.5, 4.0)
    cove.rotation_euler = (math.radians(90), 0.0, 0.0)
    cove.data.materials.append(flat_material("CoveMat", (0.01, 0.011, 0.013), 1.0, 0.0))

    yes_glass = glass_material("YesGlass", (0.012, 0.04, 0.026), YES)
    no_glass = glass_material("NoGlass", (0.045, 0.01, 0.008), NO)
    yes_core = core_material("YesCore", (0.05, 0.28, 0.16))
    no_core = core_material("NoCore", (0.32, 0.05, 0.04))

    specs = [
        (-3.15, 1.15, 0.55, 0.2, True),
        (-2.45, 1.85, 0.42, 1.1, False),
        (-1.75, 0.85, 0.38, 2.2, True),
        (-1.05, 2.35, 0.5, 0.6, True),
        (-0.35, 1.25, 0.46, 1.7, False),
        (0.35, 2.05, 0.55, 2.8, False),
        (1.05, 0.95, 0.4, 0.9, True),
        (1.75, 1.7, 0.48, 1.9, True),
        (2.45, 2.45, 0.36, 0.4, False),
        (3.15, 1.35, 0.44, 2.5, True),
        (3.85, 0.75, 0.32, 1.4, False),
    ]

    for index, (x, base, amp, phase, is_yes) in enumerate(specs):
        y = -0.18 * abs(index - 5)
        shell = cube(f"Bar{index}")
        shell.location = (x, y, base * 0.5)
        shell.scale = (0.34, 0.34, base)
        shell.parent = rig
        bevel = shell.modifiers.new("Bevel", "BEVEL")
        bevel.width = 0.012
        bevel.segments = 2
        shell.data.materials.append(yes_glass if is_yes else no_glass)

        core = cube(f"Core{index}")
        core.location = (x, y, base * 0.46)
        core.scale = (0.12, 0.12, base * 0.72)
        core.parent = rig
        core.data.materials.append(yes_core if is_yes else no_core)

        def height(frame: int, base=base, amp=amp, phase=phase) -> float:
            return base + amp * wave(frame, phase)

        channels.append(Channel(shell, "scale", 2, height))
        channels.append(Channel(shell, "location", 2, lambda f, height=height: height(f) * 0.5))
        channels.append(Channel(core, "scale", 2, lambda f, height=height: height(f) * 0.62))
        channels.append(Channel(core, "location", 2, lambda f, height=height: height(f) * 0.42))

    mote_yes = mote_material("MoteYes", YES, 3.2)
    mote_no = mote_material("MoteNo", NO, 3.2)
    mote_warm = mote_material("MoteWarm", WARM, 1.4)
    mote_mats = [mote_warm, mote_yes, mote_warm, mote_no, mote_warm]

    for index in range(36):
        radius = 0.018 + (index % 4) * 0.008
        mote = icosphere(f"Mote{index}", radius)
        orbit = 1.5 + (index % 7) * 0.32
        phase = index * 0.47
        turns = 1 if index % 3 else 2
        z0 = 0.4 + (index % 8) * 0.32
        zamp = 0.1 + (index % 3) * 0.04
        mote.data.materials.append(mote_mats[index % len(mote_mats)])
        mote.parent = rig
        channels.append(
            Channel(
                mote,
                "location",
                0,
                lambda f, orbit=orbit, phase=phase, turns=turns: orbit * math.cos(turns * 2.0 * math.pi * (f - 1) / FRAMES + phase),
            )
        )
        channels.append(
            Channel(
                mote,
                "location",
                1,
                lambda f, orbit=orbit, phase=phase, turns=turns: orbit * math.sin(turns * 2.0 * math.pi * (f - 1) / FRAMES + phase) * 0.55,
            )
        )
        channels.append(
            Channel(
                mote,
                "location",
                2,
                lambda f, z0=z0, zamp=zamp, phase=phase: z0 + zamp * wave(f, phase),
            )
        )

    add_light(scene, "Key", (5.6, -5.4, 2.6), 480, 4.2, (1.0, 0.95, 0.88), target)
    add_light(scene, "Rim", (-4.6, 3.4, 3.6), 260, 3.2, (0.72, 0.84, 1.0), target)
    add_light(scene, "Fill", (1.2, -3.0, 1.4), 40, 6.0, (1.0, 0.97, 0.94), target)
    return channels


def apply_pose(channels: list[Channel], frame: int, insert: bool) -> None:
    for channel in channels:
        channel.apply(frame, insert)


def render_preview(scene: bpy.types.Scene, channels: list[Channel]) -> None:
    PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)
    scene.eevee.taa_render_samples = 8
    scene.render.filepath = str(PREVIEW_PATH)
    for frame in (36, 37):
        started = time.perf_counter()
        scene.frame_set(frame)
        apply_pose(channels, frame, insert=False)
        bpy.context.view_layer.update()
        bpy.ops.render.render(write_still=True)
        print(f"FRAME_SECONDS {frame} {time.perf_counter() - started:.1f}")
    print(f"PREVIEW {PREVIEW_PATH}")


def render_animation(scene: bpy.types.Scene, channels: list[Channel]) -> None:
    if FRAME_DIR.exists():
        shutil.rmtree(FRAME_DIR)
    FRAME_DIR.mkdir(parents=True, exist_ok=True)
    scene.eevee.taa_render_samples = 16
    print(f"KEYING {FRAMES} frames")
    for frame in range(1, FRAMES + 1):
        apply_pose(channels, frame, insert=True)
        if frame % 24 == 0:
            print(f"KEYED {frame}")
    scene.render.filepath = str(FRAME_DIR / "frame_")
    print("RENDER_START")
    bpy.ops.render.render(animation=True)
    print("RENDER_DONE")


def run_ffmpeg(args: list[str]) -> None:
    print("FFMPEG", " ".join(args))
    subprocess.run(args, check=True)


def encode() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pattern = str(FRAME_DIR / "frame_%04d.png")
    webm = OUT_DIR / "hero.webm"
    mp4 = OUT_DIR / "hero.mp4"
    poster = OUT_DIR / "poster.jpg"
    still = FRAME_DIR / "frame_0036.png"

    for crf in (38, 44, 50, 56):
        run_ffmpeg(
            [
                "ffmpeg",
                "-y",
                "-framerate",
                str(FPS),
                "-start_number",
                "1",
                "-i",
                pattern,
                "-c:v",
                "libvpx-vp9",
                "-b:v",
                "0",
                "-crf",
                str(crf),
                "-row-mt",
                "1",
                "-deadline",
                "good",
                "-cpu-used",
                "2",
                "-an",
                "-pix_fmt",
                "yuv420p",
                str(webm),
            ]
        )
        if webm.stat().st_size <= MAX_BYTES:
            break
    if webm.stat().st_size > MAX_BYTES:
        raise RuntimeError(f"webm still over 4 MB: {webm.stat().st_size}")

    for crf in (28, 32, 36, 40):
        run_ffmpeg(
            [
                "ffmpeg",
                "-y",
                "-framerate",
                str(FPS),
                "-start_number",
                "1",
                "-i",
                pattern,
                "-c:v",
                "libx264",
                "-preset",
                "slow",
                "-crf",
                str(crf),
                "-an",
                "-movflags",
                "+faststart",
                "-pix_fmt",
                "yuv420p",
                str(mp4),
            ]
        )
        if mp4.stat().st_size <= MAX_BYTES:
            break
    if mp4.stat().st_size > MAX_BYTES:
        raise RuntimeError(f"mp4 still over 4 MB: {mp4.stat().st_size}")

    run_ffmpeg(["ffmpeg", "-y", "-i", str(still), "-q:v", "3", str(poster)])
    print(f"SIZE webm {webm.stat().st_size}")
    print(f"SIZE mp4 {mp4.stat().st_size}")
    print(f"SIZE poster {poster.stat().st_size}")
    print("ENCODE_DONE")


def main() -> None:
    preview = parse_args()
    scene = reset_scene()
    channels = build(scene)
    if preview:
        render_preview(scene, channels)
        return
    render_animation(scene, channels)
    encode()


if __name__ == "__main__":
    main()

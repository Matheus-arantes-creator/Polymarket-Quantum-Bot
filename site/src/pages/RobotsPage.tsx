import { useEffect, useState } from "react";

interface Robot {
  id: string;
  name: string;
  line: string;
  where: string;
  plan: "todos" | "cheio";
  does: string;
  when: string;
  guard: string;
}

export const ROBOTS: Robot[] = [
  { id: "arbitrage", name: "Dutch Book", plan: "todos", line: "Procura mercados em que comprar SIM e NÃO juntos custa menos do que 1 depois da taxa.", where: "Qualquer mercado de duas opções com bom volume.", does: "Compara os dois preços do mesmo mercado.", when: "Entra quando a soma fica abaixo de 1 depois da taxa.", guard: "Se a conta não fecha, ele não entra." },
  { id: "dump_hedge", name: "Caça-Queda", plan: "todos", line: "Entra no lado que caiu rápido demais e usa o outro lado como proteção, se a conta fechar.", where: "Bitcoin, Ethereum e Solana de 5, 15 e 60 minutos.", does: "Olha a queda recente de um dos lados.", when: "Entra só se o outro lado ainda serve de proteção.", guard: "Sem proteção que caiba na conta, ele espera." },
  { id: "market_making", name: "Maker Spread", plan: "todos", line: "Deixa ofertas de compra e venda paradas perto do preço do meio.", where: "Os mercados com mais volume.", does: "Mantém ofertas dos dois lados.", when: "Cancela e refaz quando o mercado anda.", guard: "Não corre atrás do preço fora da faixa." },
  { id: "convergence", name: "Reta Final", plan: "todos", line: "Compra o favorito perto do fim do mercado quando o preço ainda deixa margem depois da taxa.", where: "Mercados que encerram em até 72 horas.", does: "Olha o favorito e o tempo que falta.", when: "Entra perto do fim, se a margem depois da taxa existir.", guard: "Fora da janela de 72 horas, ele não entra." },
  { id: "whale_copy", name: "Copy Baleia", plan: "todos", line: "Acompanha carteiras que você escolhe, com limite de valor e filtro de preço.", where: "Mercados onde a carteira escolhida opera.", does: "Repete o lado da carteira que você indicou.", when: "Só dentro do limite e do filtro de preço.", guard: "Sem carteira escolhida, ele não opera." },
  { id: "risk_exit", name: "Escudo", plan: "cheio", line: "Cuida das posições abertas: sai no ganho, sai na perda, sai se a tese ficou errada ou perto do fim.", where: "Todas as suas posições.", does: "Acompanha o que já está aberto.", when: "Sai pelas regras que você definiu.", guard: "Tem um botão para parar tudo." },
  { id: "crypto_short", name: "Cripto Curto", plan: "cheio", line: "Compara a chance calculada por um modelo com o preço do mercado, e só entra em horários permitidos.", where: "Bitcoin, Ethereum e Solana de 5, 15 e 60 minutos.", does: "Compara o modelo com o preço da tela.", when: "Entra só se a diferença existir e o horário estiver liberado.", guard: "Fora do horário, ele fica parado." },
  { id: "oscillation", name: "Oscilação", plan: "cheio", line: "Percebe quando o preço vai e volta dentro da janela e entra contra o último movimento.", where: "Bitcoin, Ethereum e Solana de 15 minutos.", does: "Observa o vai e vem do preço.", when: "Entra contra o último movimento, com ordem que fica no livro.", guard: "Se o preço não está oscilando, ele espera." },
  { id: "weather_city", name: "Clima por Cidade", plan: "cheio", line: "Compara a previsão de temperatura de vários modelos com o preço de cada faixa.", where: "Mercados de temperatura de 16 cidades.", does: "Junta as previsões e olha o preço da faixa.", when: "Entra quando a previsão e o preço divergem.", guard: "Sem previsão suficiente, ele não entra." },
  { id: "wallet_consensus", name: "Consenso de Carteiras", plan: "cheio", line: "Entra quando 2 ou mais carteiras bem pontuadas apostam no mesmo lado na mesma janela.", where: "Bitcoin de 15 minutos.", does: "Conta quantas carteiras coincidem.", when: "Entra a partir de duas no mesmo lado.", guard: "Uma carteira sozinha não basta." },
];

export function RobotsPage() {
  const [filter, setFilter] = useState<"todos" | "todos-planos" | "cheio">("todos");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("robo");
    if (id && ROBOTS.some((robot) => robot.id === id)) setOpen(id);
  }, []);
  const list = ROBOTS.filter((robot) => {
    if (filter === "todos-planos") return robot.plan === "todos";
    if (filter === "cheio") return robot.plan === "cheio";
    return true;
  });
  const current = ROBOTS.find((robot) => robot.id === open) ?? null;
  return (
    <section className="wrap section">
      <h1>Robôs</h1>
      <div className="filters">
        <button className={filter === "todos" ? "ghost on" : "ghost"} type="button" onClick={() => setFilter("todos")}>Todos</button>
        <button className={filter === "todos-planos" ? "ghost on" : "ghost"} type="button" onClick={() => setFilter("todos-planos")}>Todos os planos</button>
        <button className={filter === "cheio" ? "ghost on" : "ghost"} type="button" onClick={() => setFilter("cheio")}>7, 30 e 90 dias</button>
      </div>
      <div className="robot-grid">
        {list.map((robot) => (
          <button key={robot.id} className="robot" type="button" onClick={() => setOpen(robot.id)}>
            <h3>{robot.name}</h3>
            <p>{robot.line}</p>
            <p className="muted">Onde atua: {robot.where}</p>
            <p className="tag">{robot.plan === "todos" ? "Todos os planos" : "Planos de 7, 30 e 90 dias"}</p>
          </button>
        ))}
      </div>
      {current ? (
        <article className="detail chart-card">
          <h2>{current.name}</h2>
          <p><strong>O que ele faz.</strong> {current.does}</p>
          <p><strong>Quando entra.</strong> {current.when}</p>
          <p><strong>Como se protege.</strong> {current.guard}</p>
          <button className="ghost" type="button" onClick={() => setOpen(null)}>Fechar</button>
        </article>
      ) : null}
    </section>
  );
}

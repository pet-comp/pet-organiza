// Confete em canvas, sem dependências. Usado na abertura de caixas e na revelação dos cubos.
// Respeita "reduzir movimento" do sistema (nesse caso não dispara nada).

export interface OpcoesConfete {
  cores: string[];
  quantidade: number;
  origemX?: number;       // 0..1 da largura da tela (padrão 0.5)
  origemY?: number;       // 0..1 da altura da tela (padrão 0.5)
  duracao?: number;       // ms (padrão 2500)
  espalhamento?: number;  // graus de abertura do leque (padrão 360 = explosão)
  angulo?: number;        // direção central em graus; 90 = pra cima (padrão 90)
  velocidade?: number;    // velocidade inicial média em px/quadro (padrão 12)
  gravidade?: number;     // aceleração pra baixo em px/quadro² (padrão 0.32)
  container?: HTMLElement; // onde desenhar (precisa ser position: relative/absolute/fixed).
                           // Sem isso, vai pro body, por cima de tudo. Com isso, o confete
                           // fica na camada do container (dá pra pôr algo na frente dele)
}

export type PerfilConfete = Pick<OpcoesConfete, 'cores' | 'quantidade' | 'duracao'>;

// Cores e quantidade por raridade (ids da coleção rarity do Firebase)
export function perfilConfete(raridade: string): PerfilConfete {
  switch (raridade) {
    case 'raro':
      return { cores: ['#3c82f6', '#90caf9', '#bbdefb', '#ffffff'], quantidade: 70, duracao: 2300 };
    case 'epico':
      return { cores: ['#a855f7', '#ce93d8', '#e1bee7', '#ffffff'], quantidade: 110, duracao: 2700 };
    case 'lendario':
      return { cores: ['#f59e0b', '#ffe082', '#fff3c4', '#ffb300', '#ffffff'], quantidade: 200, duracao: 3500 };
    case 'dev':
      return { cores: ['#14b8a6', '#5eead4', '#ccfbf1', '#ffffff'], quantidade: 90, duracao: 2500 };
    default: // comum
      return { cores: ['#ffffff', '#cfd8dc', '#b0bec5', '#90a4ae'], quantidade: 40, duracao: 1900 };
  }
}

export function movimentoReduzido(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

// Vibração curta (funciona no Android; em outros ambientes simplesmente não faz nada)
export function vibrar(padrao: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(padrao);
    }
  } catch {
    // sem vibração disponível
  }
}

interface Particula {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  largura: number;
  altura: number;
  cor: string;
  redonda: boolean;
  oscilacao: number;
  velOscilacao: number;
}

// Dispara o confete e resolve a promessa quando terminar (ou na hora, se não houver animação)
export function dispararConfete(opcoes: OpcoesConfete): Promise<void> {
  if (
    typeof document === 'undefined' ||
    opcoes.quantidade <= 0 ||
    opcoes.cores.length === 0 ||
    movimentoReduzido()
  ) {
    return Promise.resolve();
  }

  const container = opcoes.container;
  const largura = container ? container.clientWidth : window.innerWidth;
  const altura = container ? container.clientHeight : window.innerHeight;
  if (largura === 0 || altura === 0) return Promise.resolve();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(largura * dpr);
  canvas.height = Math.round(altura * dpr);
  canvas.style.position = container ? 'absolute' : 'fixed';
  canvas.style.top = '0';
  canvas.style.left = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  if (!container) canvas.style.zIndex = '10001'; // acima dos overlays (9999)

  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve();
  ctx.scale(dpr, dpr);
  (container ?? document.body).appendChild(canvas);

  const origemX = (opcoes.origemX ?? 0.5) * largura;
  const origemY = (opcoes.origemY ?? 0.5) * altura;
  const duracao = opcoes.duracao ?? 2500;
  const espalhamento = opcoes.espalhamento ?? 360;
  const angulo = opcoes.angulo ?? 90;
  const velocidade = opcoes.velocidade ?? 12;
  const gravidade = opcoes.gravidade ?? 0.32;

  const particulas: Particula[] = [];
  for (let i = 0; i < opcoes.quantidade; i++) {
    const graus = angulo + (Math.random() - 0.5) * espalhamento;
    const rad = (graus * Math.PI) / 180;
    const vel = velocidade * (0.45 + Math.random() * 0.75);
    const tamanho = 11 + Math.random() * 10; // tamanho dos pedaços em px: ajuste aqui se quiser maiores/menores
    particulas.push({
      x: origemX,
      y: origemY,
      vx: Math.cos(rad) * vel,
      vy: -Math.sin(rad) * vel,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.4,
      largura: tamanho,
      altura: tamanho * (0.5 + Math.random() * 0.6),
      cor: opcoes.cores[Math.floor(Math.random() * opcoes.cores.length)],
      redonda: Math.random() < 0.25,
      oscilacao: Math.random() * Math.PI * 2,
      velOscilacao: 0.1 + Math.random() * 0.2,
    });
  }

  return new Promise<void>((resolve) => {
    const inicio = performance.now();
    let ultimo = inicio;

    const quadro = (agora: number) => {
      if (!canvas.isConnected) {
        // o container saiu da tela (ex.: card fechado): para de desenhar
        resolve();
        return;
      }
      const decorrido = agora - inicio;
      const dt = Math.min((agora - ultimo) / 16.67, 3); // compensa telas de 90/120 Hz
      ultimo = agora;

      ctx.clearRect(0, 0, largura, altura);
      const fade = Math.max(0, Math.min(1, (duracao - decorrido) / (duracao * 0.35)));

      let vivas = 0;
      for (const p of particulas) {
        p.vx *= Math.pow(0.985, dt);
        p.vy = p.vy * Math.pow(0.985, dt) + gravidade * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        p.oscilacao += p.velOscilacao * dt;

        if (p.y > altura + 40) continue; // saiu da tela por baixo
        vivas++;

        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.cor;
        const achatar = Math.abs(Math.cos(p.oscilacao)); // efeito de papel girando
        if (p.redonda) {
          ctx.beginPath();
          ctx.arc(0, 0, p.largura / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.largura / 2, (-p.altura / 2) * achatar, p.largura, p.altura * achatar);
        }
        ctx.restore();
      }

      if (decorrido < duracao && vivas > 0) {
        requestAnimationFrame(quadro);
      } else {
        canvas.remove();
        resolve();
      }
    };

    requestAnimationFrame(quadro);
  });
}
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Ditado por voz no Composer do Consultor — Web Speech API do próprio navegador.
 * Sem backend, sem custo, sem schema: a fala vira texto no campo que já existe e
 * quem envia continua sendo o usuário (mesma disciplina do "a IA propõe, o humano
 * confirma").
 *
 * O `lib.dom` do TypeScript já traz os EVENTOS (`SpeechRecognitionEvent`,
 * `SpeechRecognitionErrorEvent`) mas NÃO a interface do reconhecedor nem o
 * construtor global — por isso a declaração mínima abaixo.
 */
interface Reconhecedor {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((evento: SpeechRecognitionEvent) => void) | null;
  onerror: ((evento: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

type ConstrutorReconhecedor = new () => Reconhecedor;

declare global {
  interface Window {
    SpeechRecognition?: ConstrutorReconhecedor;
    webkitSpeechRecognition?: ConstrutorReconhecedor;
  }
}

/** Teto de segurança: microfone aberto nunca fica ligado esquecido. */
const MS_TETO_ESCUTA = 45_000;

/**
 * Erros do reconhecedor traduzidos para o que a pessoa pode FAZER a respeito.
 * `aborted` fica de fora de propósito: foi o usuário que parou, não é erro.
 */
const MENSAGEM_DE: Partial<Record<SpeechRecognitionErrorCode, string>> = {
  'not-allowed':
    'Microfone bloqueado. Libere o acesso ao microfone nas permissões do navegador e toque de novo.',
  'service-not-allowed':
    'Microfone bloqueado. Libere o acesso ao microfone nas permissões do navegador e toque de novo.',
  'no-speech': 'Não ouvi nada. Toque no microfone e fale.',
  'audio-capture': 'Nenhum microfone encontrado neste aparelho.',
  network: 'O ditado precisa de internet. Verifique a conexão e tente de novo.',
  'language-not-supported': 'Este navegador não faz ditado em português.',
};

function construtor(): ConstrutorReconhecedor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

export type Ditado = {
  /** Falso quando o navegador não tem a API — o botão nem chega a existir. */
  suportado: boolean;
  escutando: boolean;
  erro: string | null;
  /** Começa a escutar, ou para se já estiver escutando. */
  alternar: () => void;
  /** Para de escutar sem descartar o que já foi transcrito. */
  parar: () => void;
};

/**
 * @param aoTranscrever recebe a transcrição INTEIRA da sessão de fala atual
 *   (parciais inclusive) a cada atualização. Quem chama decide onde colar o
 *   trecho; aqui não se guarda texto nenhum.
 */
export function useDitado(aoTranscrever: (trecho: string) => void): Ditado {
  const [suportado] = useState(() => Boolean(construtor()));
  const [escutando, setEscutando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const reconhecedorRef = useRef<Reconhecedor | null>(null);
  const tetoRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A callback é lida pelos handlers do reconhecedor, que sobrevivem a
  // re-renders: ela vive numa ref para nunca ficar velha.
  const aoTranscreverRef = useRef(aoTranscrever);

  useEffect(() => {
    aoTranscreverRef.current = aoTranscrever;
  }, [aoTranscrever]);

  const encerrar = useCallback(() => {
    if (tetoRef.current !== null) {
      clearTimeout(tetoRef.current);
      tetoRef.current = null;
    }
    reconhecedorRef.current = null;
    setEscutando(false);
  }, []);

  const parar = useCallback(() => {
    reconhecedorRef.current?.stop();
  }, []);

  const alternar = useCallback(() => {
    if (reconhecedorRef.current) {
      parar();
      return;
    }

    const Reconhecimento = construtor();
    if (!Reconhecimento) return;

    // A API exige contexto seguro. No dev server da rede local (HTTP puro) o
    // objeto existe mas o navegador nega o microfone — avisar é mais honesto
    // que deixar tentar e falhar com "bloqueado".
    if (!window.isSecureContext) {
      setErro('O ditado só funciona em HTTPS. Abra o app pelo endereço publicado.');
      return;
    }

    const reconhecedor = new Reconhecimento();
    reconhecedor.lang = 'pt-BR';
    reconhecedor.continuous = true;
    reconhecedor.interimResults = true;
    reconhecedor.maxAlternatives = 1;

    reconhecedor.onresult = (evento) => {
      let trecho = '';
      for (let i = 0; i < evento.results.length; i += 1) {
        trecho += evento.results[i][0].transcript;
      }
      aoTranscreverRef.current(trecho.trim());
    };

    reconhecedor.onerror = (evento) => {
      if (evento.error !== 'aborted') {
        setErro(MENSAGEM_DE[evento.error] ?? 'O ditado falhou. Tente de novo.');
      }
      encerrar();
    };

    reconhecedor.onend = encerrar;

    try {
      reconhecedor.start();
    } catch {
      setErro('O ditado não conseguiu começar. Tente de novo.');
      return;
    }

    setErro(null);
    reconhecedorRef.current = reconhecedor;
    setEscutando(true);
    tetoRef.current = setTimeout(() => reconhecedor.stop(), MS_TETO_ESCUTA);
  }, [encerrar, parar]);

  // Sair da aba com o microfone aberto deixaria o indicador do navegador aceso
  // e o reconhecedor vivo. `abort()` descarta o resultado pendente de propósito:
  // o componente que receberia o texto já não existe.
  useEffect(() => {
    return () => {
      if (tetoRef.current !== null) clearTimeout(tetoRef.current);
      reconhecedorRef.current?.abort();
      reconhecedorRef.current = null;
    };
  }, []);

  return { suportado, escutando, erro, alternar, parar };
}

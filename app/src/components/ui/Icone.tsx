import type { LucideIcon, LucideProps } from 'lucide-react';
import {
  Utensils, ShoppingCart, Car, House, PartyPopper, Pill, Receipt, Tv, ShoppingBag,
  Banknote, Briefcase, TrendingUp, Coffee, Fuel, Bus, Plane, BookOpen, Gift, Dog,
  Lightbulb, Smartphone, HeartPulse, Dumbbell, Shirt, Gamepad2, Film, Scissors, Wrench,
  GraduationCap, Baby, Cat, Wifi, Droplets, Zap, CreditCard, PiggyBank, Wallet, Landmark,
  HandCoins, CircleDollarSign, Gem, Music, Palette, Coins, Star, Building2, Target,
  Umbrella, Laptop, Rocket, Guitar, Bike, Heart, Beer, LifeBuoy, Stethoscope, Sofa,
  Repeat, Tag,
} from 'lucide-react';

/**
 * Registro central de ícones (Lucide) do app.
 *
 * O campo `icone` de categoria/conta/meta guarda um NOME kebab-case do Lucide
 * (ex.: 'shopping-cart'). Este mapa resolve o nome → componente. Dados legados
 * ainda em EMOJI continuam funcionando: `resolverIcone` cai no mapa
 * `EMOJI_PARA_LUCIDE` e, no pior caso, o `<Icone>` renderiza o texto cru.
 */
export const MAPA_ICONES = {
  // Despesas / gastos
  utensils: Utensils,
  'shopping-cart': ShoppingCart,
  car: Car,
  house: House,
  'party-popper': PartyPopper,
  pill: Pill,
  stethoscope: Stethoscope,
  receipt: Receipt,
  tv: Tv,
  repeat: Repeat,
  'shopping-bag': ShoppingBag,
  coffee: Coffee,
  beer: Beer,
  fuel: Fuel,
  bus: Bus,
  plane: Plane,
  'book-open': BookOpen,
  gift: Gift,
  dog: Dog,
  cat: Cat,
  lightbulb: Lightbulb,
  smartphone: Smartphone,
  'heart-pulse': HeartPulse,
  dumbbell: Dumbbell,
  shirt: Shirt,
  'gamepad-2': Gamepad2,
  film: Film,
  scissors: Scissors,
  wrench: Wrench,
  'graduation-cap': GraduationCap,
  baby: Baby,
  wifi: Wifi,
  droplets: Droplets,
  sofa: Sofa,
  music: Music,
  palette: Palette,
  // Receitas / dinheiro / contas
  banknote: Banknote,
  briefcase: Briefcase,
  'trending-up': TrendingUp,
  wallet: Wallet,
  landmark: Landmark,
  'credit-card': CreditCard,
  'piggy-bank': PiggyBank,
  'hand-coins': HandCoins,
  'circle-dollar-sign': CircleDollarSign,
  coins: Coins,
  gem: Gem,
  star: Star,
  'building-2': Building2,
  // Metas
  target: Target,
  umbrella: Umbrella,
  'life-buoy': LifeBuoy,
  laptop: Laptop,
  rocket: Rocket,
  guitar: Guitar,
  bike: Bike,
  heart: Heart,
  zap: Zap,
  // fallback genérico
  tag: Tag,
} satisfies Record<string, LucideIcon>;

export type NomeIcone = keyof typeof MAPA_ICONES;

/**
 * Mapa de compatibilidade: emoji legado (dados antigos no banco, antes da
 * migração 0012) → nome Lucide. Garante que contas/categorias/metas já
 * existentes apareçam como ícone Lucide mesmo antes de rodar a migração.
 */
export const EMOJI_PARA_LUCIDE: Record<string, NomeIcone> = {
  // categorias (seed + seletor)
  '🍔': 'utensils', '🛒': 'shopping-cart', '🚗': 'car', '🏠': 'house',
  '🎉': 'party-popper', '💊': 'pill', '🧾': 'receipt', '📺': 'tv',
  '🛍️': 'shopping-bag', '💰': 'banknote', '💼': 'briefcase', '📈': 'trending-up',
  '🍺': 'beer', '☕': 'coffee', '🎬': 'film', '💅': 'palette', '🔧': 'wrench',
  '🚌': 'bus', '📚': 'book-open', '🎁': 'gift', '🐶': 'dog', '💡': 'lightbulb',
  '📱': 'smartphone', '🏥': 'stethoscope', '👕': 'shirt', '🎮': 'gamepad-2',
  '✈️': 'plane', '⛽': 'fuel',
  // contas (seed + seletor)
  '👛': 'wallet', '💵': 'banknote', '🏦': 'landmark', '💳': 'credit-card',
  '🏧': 'landmark', '🐷': 'piggy-bank', '📥': 'hand-coins', '💎': 'gem',
  '⭐': 'star', '🟣': 'circle-dollar-sign', '🟠': 'circle-dollar-sign',
  '🔵': 'circle-dollar-sign', '🟢': 'circle-dollar-sign', '💜': 'circle-dollar-sign',
  // metas (seletor)
  '🎯': 'target', '🛟': 'life-buoy', '💻': 'laptop', '🎓': 'graduation-cap',
  '💍': 'gem', '🏖️': 'umbrella', '👶': 'baby', '🚀': 'rocket', '🎸': 'guitar',
};

/** Resolve um `icone` (nome Lucide OU emoji legado) para o componente Lucide. */
export function resolverIcone(nome?: string | null): LucideIcon | null {
  if (!nome) return null;
  const chave = nome.trim();
  if (chave in MAPA_ICONES) return MAPA_ICONES[chave as NomeIcone];
  const viaEmoji = EMOJI_PARA_LUCIDE[chave];
  if (viaEmoji) return MAPA_ICONES[viaEmoji];
  return null;
}

/**
 * Normaliza o valor inicial de um seletor: nome Lucide → ele mesmo; emoji
 * legado → nome Lucide correspondente; desconhecido/vazio → `padrao`. Garante
 * que o seletor comece já destacando um ícone válido, inclusive ao editar
 * registros antigos ainda em emoji.
 */
export function nomeIconeInicial(valor: string | null | undefined, padrao: NomeIcone): NomeIcone {
  if (!valor) return padrao;
  const v = valor.trim();
  if (v in MAPA_ICONES) return v as NomeIcone;
  if (EMOJI_PARA_LUCIDE[v]) return EMOJI_PARA_LUCIDE[v];
  return padrao;
}

export type IconeProps = Omit<LucideProps, 'ref'> & {
  /** Nome Lucide (kebab-case) ou emoji legado. */
  nome?: string | null;
};

/**
 * Renderiza o ícone de uma entidade a partir do seu `nome` (Lucide ou emoji).
 * Desconhecido → renderiza o texto cru (compat) e, se vazio, uma `Tag`.
 */
export function Icone({ nome, size = 20, strokeWidth = 2, ...rest }: IconeProps) {
  const Comp = resolverIcone(nome);
  if (Comp) return <Comp size={size} strokeWidth={strokeWidth} aria-hidden {...rest} />;
  // Valor não resolvido: se for emoji legado (tem caractere não-ASCII), renderiza
  // como texto (compat); se for um nome desconhecido (ASCII, ex.: 'foo-bar'),
  // evita mostrar texto cru e cai na Tag genérica.
  const valor = nome?.trim();
  if (valor && [...valor].some((ch) => ch.charCodeAt(0) > 127))
    return (
      <span aria-hidden className={rest.className}>
        {valor}
      </span>
    );
  return <Tag size={size} strokeWidth={strokeWidth} aria-hidden {...rest} />;
}

/** Ícones oferecidos no seletor de CATEGORIA. */
export const ICONES_CATEGORIA: NomeIcone[] = [
  'utensils', 'shopping-cart', 'car', 'house', 'party-popper', 'pill', 'stethoscope',
  'receipt', 'tv', 'repeat', 'shopping-bag', 'coffee', 'beer', 'fuel', 'bus', 'plane', 'book-open',
  'gift', 'dog', 'cat', 'lightbulb', 'smartphone', 'heart-pulse', 'dumbbell', 'shirt',
  'gamepad-2', 'film', 'scissors', 'wrench', 'graduation-cap', 'baby', 'sofa', 'wifi',
  'droplets', 'music', 'palette', 'banknote', 'briefcase', 'trending-up', 'coins',
  'hand-coins', 'circle-dollar-sign', 'tag',
];

/** Ícones oferecidos no seletor de CONTA. */
export const ICONES_CONTA: NomeIcone[] = [
  'wallet', 'banknote', 'landmark', 'credit-card', 'piggy-bank', 'coins', 'hand-coins',
  'circle-dollar-sign', 'building-2', 'smartphone', 'gem', 'star',
];

/** Ícones oferecidos no seletor de META. */
export const ICONES_META: NomeIcone[] = [
  'target', 'life-buoy', 'umbrella', 'plane', 'house', 'car', 'laptop', 'smartphone',
  'graduation-cap', 'gem', 'gift', 'gamepad-2', 'baby', 'dog', 'rocket', 'guitar',
  'bike', 'dumbbell', 'heart', 'piggy-bank', 'coins', 'star',
];

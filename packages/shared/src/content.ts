import bankJson from '../content/bank.json';
import buildingsJson from '../content/buildings.json';
import cropsJson from '../content/crops.json';
import economyJson from '../content/economy.json';
import itemsJson from '../content/items.json';
import natureJson from '../content/nature.json';
import questsJson from '../content/quests.json';
import recipesJson from '../content/recipes.json';
import toolsJson from '../content/tools.json';
import type { LeisurePrice } from './types';

export type ItemCategory = 'resource' | 'seed' | 'crafted' | 'decoration';
export type ItemBag = Record<string, number>;

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
}

export interface ToolDef {
  id: string;
  name: string;
  description: string;
}

export interface NatureDef {
  id: string;
  name: string;
  action: string;
  tool: string;
  coins: number;
  /** Study minutes to clear it. Counted in plain minutes, not effort, so it's easy to plan. */
  minutes: number;
  yields: ItemBag;
}

export interface CropDef {
  id: string;
  name: string;
  seed: string;
  effort: number;
  yields: ItemBag;
}

export interface BuildingDef {
  id: string;
  name: string;
  description: string;
  w: number;
  h: number;
  coins: number;
  items: ItemBag;
  effort: number;
  tool?: string;
  upgradesFrom?: string;
  requires?: string[];
  buildable?: boolean;
  placement?: 'land' | 'water';
  cropSlot?: boolean;
  produces?: { item: string; effortPerUnit: number; capacity: number };
  max: number;
}

export interface RecipeDef {
  id: string;
  name: string;
  inputs: ItemBag;
  outputs: ItemBag;
  coins: number;
  effort: number;
  station?: string;
  tool?: string;
}

export interface QuestDef {
  id: string;
  title: string;
  text: string;
  counter: string;
  target: number;
  reward: { coins: number; items: ItemBag };
}

export interface BankDef {
  sells: Record<string, number>;
  buys: Record<string, number>;
}

export interface EconomyDef {
  curve: { r0: number; tau: number; alpha: number };
  modeMultipliers: { study: number; work: number; hobby: number };
  beta: { min: number; max: number; groupBonus: number };
  arbitrage: { maxProfitPerMinute: number; referenceMinutes: number; note: string };
  plots: { base: number; growth: number; size: number; maxPlots: number };
  builderSlots: { start: number; max: number; base: number; growth: number };
  storage: { base: number; perStorehouse: number };
  wellCropBonus: number;
  suggestedLeisure: Record<string, LeisurePrice>;
}

/** Everything stored under `config/*`. The seed script writes these documents. */
export interface GameContent {
  economy: EconomyDef;
  items: ItemDef[];
  tools: ToolDef[];
  nature: NatureDef[];
  crops: CropDef[];
  buildings: BuildingDef[];
  recipes: RecipeDef[];
  quests: QuestDef[];
  bank: BankDef;
}

export const CONTENT: GameContent = {
  economy: economyJson as unknown as EconomyDef,
  items: itemsJson as unknown as ItemDef[],
  tools: toolsJson as unknown as ToolDef[],
  nature: natureJson as unknown as NatureDef[],
  crops: cropsJson as unknown as CropDef[],
  buildings: buildingsJson as unknown as BuildingDef[],
  recipes: recipesJson as unknown as RecipeDef[],
  quests: questsJson as unknown as QuestDef[],
  bank: bankJson as unknown as BankDef,
};

export const ECONOMY = CONTENT.economy;

function index<T extends { id: string }>(list: T[]): Record<string, T> {
  return Object.fromEntries(list.map((x) => [x.id, x]));
}

export interface ContentIndex {
  content: GameContent;
  items: Record<string, ItemDef>;
  tools: Record<string, ToolDef>;
  nature: Record<string, NatureDef>;
  crops: Record<string, CropDef>;
  buildings: Record<string, BuildingDef>;
  recipes: Record<string, RecipeDef>;
  quests: Record<string, QuestDef>;
}

/** Config docs seeded before nature took minutes have none: use the bundled value. */
function withMinutes(n: NatureDef): NatureDef {
  if (typeof n.minutes === 'number' && n.minutes > 0) return n;
  const bundled = (natureJson as unknown as NatureDef[]).find((b) => b.id === n.id);
  return { ...n, minutes: bundled?.minutes ?? 30 };
}

export function indexContent(content: GameContent): ContentIndex {
  return {
    content,
    items: index(content.items),
    tools: index(content.tools),
    nature: index(content.nature.map(withMinutes)),
    crops: index(content.crops),
    buildings: index(content.buildings),
    recipes: index(content.recipes),
    quests: index(content.quests),
  };
}

export const DEFAULT_CONTENT_INDEX = indexContent(CONTENT);

/** Display name for any item, tool, building or crop id. */
export function nameOf(id: string, idx: ContentIndex = DEFAULT_CONTENT_INDEX): string {
  return (
    idx.items[id]?.name ??
    idx.tools[id]?.name ??
    idx.buildings[id]?.name ??
    idx.crops[id]?.name ??
    idx.nature[id]?.name ??
    id
  );
}

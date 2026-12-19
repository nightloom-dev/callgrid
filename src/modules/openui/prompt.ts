// Промпт UI-генерации (SPEC §5.6): ToolSpec способностей, правила, два примера.
import { generateSystemPrompt, type ToolSpec } from '@openuidev/lang-core';
import { library } from './library.ts';

// TODO contract v0.1: Capability переедет в src/contracts; список — буквально из SPEC §5.5.
export const CAPABILITIES = ['prices', 'opinions', 'weather', 'places', 'search'] as const;
export type Capability = (typeof CAPABILITIES)[number];

const str = { type: 'string' };
const num = { type: 'number' };
const strs = { type: 'array', items: str };
const io = (input: Record<string, object>, row: Record<string, object>, description: string): Omit<ToolSpec, 'name'> => ({
  description,
  inputSchema: { type: 'object', properties: input, required: Object.keys(input) },
  outputSchema: { type: 'object', properties: { rows: { type: 'array', items: { type: 'object', properties: row } } } },
});

const SPECS: Record<Capability, Omit<ToolSpec, 'name'>> = {
  prices: io({ items: strs }, { item: str, price: num, currency: str, store: str, evidence: str }, 'Product prices by item'),
  opinions: io(
    { items: strs, source: { type: 'string', enum: ['reddit', 'youtube', 'web'] } },
    { item: str, sentiment: { type: 'number', minimum: 0, maximum: 10 }, mentions: num, topComplaint: str, evidence: str },
    'Public opinion per item from one source',
  ),
  weather: io({ city: str, days: num }, { day: str, tMax: num, tMin: num, summary: str, evidence: str }, 'Daily forecast for a city'),
  places: io(
    { city: str, kinds: strs },
    { name: str, kind: str, lat: num, lng: num, rating: num, price: num, evidence: str },
    'Places of given kinds in a city',
  ),
  search: io({ q: str }, { title: str, snippet: str, url: str }, 'Web search'),
};

export const toolSpecs = (caps: readonly Capability[] = CAPABILITIES): ToolSpec[] =>
  caps.map((name) => ({ name, ...SPECS[name] }));

export const RULES = [
  'First line: root = Call([...]) listing every tile by name (hoisting); at most 7 tiles.',
  'Every tile is its own named statement; one ComparisonCard per entity, id = canonical id from the planner.',
  'Data only via Query of the declared capabilities with the given args; never invent prices or scores.',
  'For every opinions Query add a FilterToggle bound to a $variable, and that variable gates the set inside @Rank.',
  'Comparison: $kicked = [], board = @Rank(...); charts and verdict are computed from board.',
  'Plan (places/days): a Poll of 3 options bound to $vibe, @Filter(places.rows, "kind", "==", $vibe).',
  'FilterToggle speech is a short phrase of at most 60 characters taken from data, e.g. @First(reddit.rows).topComplaint.',
  'No prose, only the program.',
];

export const COMPARE_EXAMPLE = `root = Call([bars, sony, airpods, bose, reddit_toggle, verdict])
$kicked = []
$reddit = true
items = ["Sony XM5", "AirPods Max", "Bose QC Ultra"]
prices = Query("prices", {items: items}, {rows: []})
reddit = Query("opinions", {items: items, source: "reddit"}, {rows: []})
board = @Rank(prices.rows, [$reddit ? reddit.rows : []], $kicked)
bars = BarChart("Value score", board.item, board.score, "/10", @First(board).item)
sony = ComparisonCard("sony-xm5", "Sony XM5", @First(@Filter(board, "item", "==", "Sony XM5")).price, @First(@Filter(board, "item", "==", "Sony XM5")).score, ["Best ANC"], ["Case"])
airpods = ComparisonCard("airpods-max", "AirPods Max", @First(@Filter(board, "item", "==", "AirPods Max")).price, @First(@Filter(board, "item", "==", "AirPods Max")).score, ["Build"], ["Weight"])
bose = ComparisonCard("bose-qc-ultra", "Bose QC Ultra", @First(@Filter(board, "item", "==", "Bose QC Ultra")).price, @First(@Filter(board, "item", "==", "Bose QC Ultra")).score, ["Comfort"], ["Battery"])
reddit_toggle = FilterToggle("Reddit complaints", $reddit, "reddit", @First(reddit.rows).topComplaint)
verdict = VerdictBanner(@First(board).item + " wins", "$" + @Round(@Max(board.price) - @Min(board.price)), "saved vs priciest")
`;

export const PLAN_EXAMPLE = `root = Call([map, days, forecast, budget, top_toggle, verdict, vibe_poll])
$vibe = "food"
$top = false
places = Query("places", {city: "Lisbon", kinds: ["food", "culture", "nature"]}, {rows: []})
weather = Query("weather", {city: "Lisbon", days: 3}, {rows: []})
vibe_poll = Poll("What vibe?", ["food", "culture", "nature"], $vibe)
byvibe = @Filter(places.rows, "kind", "==", $vibe)
pool = $top ? @Filter(byvibe, "rating", ">=", 4.5) : byvibe
map = MapView("Lisbon " + $vibe, @Each(pool, p => {name: p.name, lat: p.lat, lng: p.lng, tag: p.kind}), true)
days = Itinerary("Day plan", [{time: "10:00", title: @First(pool).name}, {time: "14:00", title: @First(@Sort(pool, "rating", "desc")).name}])
forecast = LineChart("Max temp", weather.rows.day, weather.rows.tMax, "°C")
budget = Donut("Budget", ["Food", "Sights", "Transport"], [50, 30, 20], "€100")
top_toggle = FilterToggle("Top rated only", $top, "places", @First(pool).name)
verdict = VerdictBanner(@First(pool).name, "" + @Count(pool), "places match")
`;

export const buildSystemPrompt = (caps: readonly Capability[] = CAPABILITIES, editMode?: boolean): string =>
  generateSystemPrompt({
    library: library.toSpec(),
    promptOptions: {
      tools: toolSpecs(caps),
      toolCalls: true,
      bindings: true,
      ...(editMode ? { editMode: true } : {}),
      additionalRules: RULES,
      examples: [COMPARE_EXAMPLE, PLAN_EXAMPLE],
    },
  });

'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import HgssPcBackground from '@/components/backgrounds/HgssPcBackground';
import '@/styles/hgss.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api';
const POKEAPI_URL = 'https://pokeapi.co/api/v2';
const HGSS_MAX_DEX = 493;

const DEFAULT_IVS = {
  hp: 31,
  attack: 31,
  defense: 31,
  'special-attack': 31,
  'special-defense': 31,
  speed: 31
};

const DEFAULT_EVS = {
  hp: 0,
  attack: 0,
  defense: 0,
  'special-attack': 0,
  'special-defense': 0,
  speed: 0
};

const STAT_LABELS = {
  hp: 'HP',
  attack: 'Atk',
  defense: 'Def',
  'special-attack': 'Sp. Atk',
  'special-defense': 'Sp. Def',
  speed: 'Spe'
};

const LEARN_METHOD_LABELS = {
  'level-up': 'Nível',
  machine: 'TM/HM',
  egg: 'Ovo',
  tutor: 'Tutor'
};

// [natureName, boostedStat, loweredStat]
const NATURES = [
  ['hardy', null, null],
  ['lonely', 'attack', 'defense'],
  ['brave', 'attack', 'speed'],
  ['adamant', 'attack', 'special-attack'],
  ['naughty', 'attack', 'special-defense'],
  ['bold', 'defense', 'attack'],
  ['docile', null, null],
  ['relaxed', 'defense', 'speed'],
  ['impish', 'defense', 'special-attack'],
  ['lax', 'defense', 'special-defense'],
  ['timid', 'speed', 'attack'],
  ['hasty', 'speed', 'defense'],
  ['serious', null, null],
  ['jolly', 'speed', 'special-attack'],
  ['naive', 'speed', 'special-defense'],
  ['modest', 'special-attack', 'attack'],
  ['mild', 'special-attack', 'defense'],
  ['quiet', 'special-attack', 'speed'],
  ['bashful', null, null],
  ['rash', 'special-attack', 'special-defense'],
  ['calm', 'special-defense', 'attack'],
  ['gentle', 'special-defense', 'defense'],
  ['sassy', 'special-defense', 'speed'],
  ['careful', 'special-defense', 'special-attack'],
  ['quirky', null, null]
];

const NATURE_MAP = Object.fromEntries(
  NATURES.map(([name, plus, minus]) => [name, { plus, minus }])
);

function cleanPokeApiText(text) {
  if (!text) return '';
  return text.replace(/[\f\n\r]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractAbilityDescription(abilityData) {
  const entries = abilityData?.flavor_text_entries || [];
  const preferredVersions = ['heartgold-soulsilver', 'platinum', 'diamond-pearl'];

  const ptEntry = entries.find((item) => item.language?.name === 'pt');
  if (ptEntry?.flavor_text) return cleanPokeApiText(ptEntry.flavor_text);

  const hgssEnEntry = entries.find(
    (item) =>
      item.language?.name === 'en' &&
      preferredVersions.includes(item.version_group?.name || '')
  );
  if (hgssEnEntry?.flavor_text) return cleanPokeApiText(hgssEnEntry.flavor_text);

  const anyEnEntry = entries.find((item) => item.language?.name === 'en');
  if (anyEnEntry?.flavor_text) return cleanPokeApiText(anyEnEntry.flavor_text);

  const anyEntry = entries.find((item) => Boolean(item.flavor_text));
  if (anyEntry?.flavor_text) return cleanPokeApiText(anyEntry.flavor_text);

  const effectEn = (abilityData?.effect_entries || []).find(
    (item) => item.language?.name === 'en'
  );
  if (effectEn?.short_effect || effectEn?.effect) {
    return cleanPokeApiText(effectEn.short_effect || effectEn.effect);
  }

  return 'Descrição indisponível na PokéAPI.';
}

function extractHgssMoves(rawMoves = []) {
  const parsed = [];

  for (const entry of rawMoves) {
    const moveName = entry?.move?.name;
    if (!moveName) continue;

    const hgssDetails = (entry.version_group_details || []).filter(
      (detail) => detail.version_group?.name === 'heartgold-soulsilver'
    );
    if (hgssDetails.length === 0) continue;

    const methodsSet = new Set();
    let minLevel = null;

    for (const detail of hgssDetails) {
      const methodName = detail.move_learn_method?.name;
      if (LEARN_METHOD_LABELS[methodName]) methodsSet.add(methodName);
      if (methodName === 'level-up') {
        const lv = Number(detail.level_learned_at) || 0;
        if (minLevel === null || lv < minLevel) minLevel = lv;
      }
    }

    if (methodsSet.size > 0) {
      parsed.push({
        name: moveName,
        methods: Array.from(methodsSet),
        level: minLevel ?? 0,
        tmHmCode: null,
        tmHmSortOrder: null
      });
    }
  }

  return parsed.sort((a, b) => a.name.localeCompare(b.name));
}

function collectAncestorSpeciesNames(chainNode, targetName, ancestors = []) {
  if (!chainNode) return [];
  const currentName = chainNode.species?.name;
  if (currentName === targetName) return ancestors.filter(Boolean);

  for (const child of chainNode.evolves_to || []) {
    const nextAncestors = [...ancestors, currentName].filter(Boolean);
    if (child.species?.name === targetName) return nextAncestors;
    const deeper = collectAncestorSpeciesNames(child, targetName, nextAncestors);
    if (deeper.length > 0) return deeper;
  }

  return [];
}

function mergeEggMovesFromSpecies(baseMovesCatalog, extraEggMoves) {
  const mapByName = new Map(
    baseMovesCatalog.map((m) => [
      m.name,
      { ...m, methods: Array.from(new Set(m.methods || [])) }
    ])
  );

  for (const eggMove of extraEggMoves) {
    const existing = mapByName.get(eggMove.name);
    if (existing) {
      if (!existing.methods.includes('egg')) existing.methods.push('egg');
    } else {
      mapByName.set(eggMove.name, {
        name: eggMove.name,
        methods: ['egg'],
        level: 0,
        tmHmCode: null,
        tmHmSortOrder: null
      });
    }
  }

  return Array.from(mapByName.values()).sort((a, b) => a.name.localeCompare(b.name));
}

async function fetchInheritedHgssEggMoves(pokemonIdOrName, pokemonSpeciesName) {
  try {
    const speciesRes = await fetch(
      `${POKEAPI_URL}/pokemon-species/${encodeURIComponent(pokemonIdOrName)}`
    );
    if (!speciesRes.ok) return [];
    const speciesData = await speciesRes.json();

    const chainUrl = speciesData.evolution_chain?.url;
    if (!chainUrl) return [];

    const chainRes = await fetch(chainUrl);
    if (!chainRes.ok) return [];
    const chainData = await chainRes.json();

    const targetSpecies = pokemonSpeciesName || speciesData.name;
    const ancestors = collectAncestorSpeciesNames(chainData.chain, targetSpecies);
    if (ancestors.length === 0) return [];

    const collectedEggMoves = [];
    for (const ancestorName of ancestors) {
      const ancRes = await fetch(`${POKEAPI_URL}/pokemon/${encodeURIComponent(ancestorName)}`);
      if (!ancRes.ok) continue;
      const ancData = await ancRes.json();
      const ancHgssMoves = extractHgssMoves(ancData.moves || []);
      for (const mv of ancHgssMoves) {
        if ((mv.methods || []).includes('egg')) collectedEggMoves.push(mv);
      }
    }

    return collectedEggMoves;
  } catch {
    return [];
  }
}

function normalizeMovesCatalog(rawMoves, fallbackMoves = []) {
  if (Array.isArray(rawMoves) && rawMoves.length > 0 && typeof rawMoves[0] === 'object') {
    return rawMoves.map((m) => ({
      name: m.name,
      methods: Array.isArray(m.methods) ? m.methods : [],
      level: typeof m.level === 'number' ? m.level : 0,
      tmHmCode: m.tmHmCode || null,
      tmHmSortOrder: typeof m.tmHmSortOrder === 'number' ? m.tmHmSortOrder : null
    }));
  }
  const sourceList =
    Array.isArray(rawMoves) && rawMoves.length > 0 ? rawMoves : fallbackMoves;
  return sourceList.map((m) =>
    typeof m === 'string'
      ? { name: m, methods: [], level: 0, tmHmCode: null, tmHmSortOrder: null }
      : m
  );
}

function parseTmHmNumber(code) {
  if (!code) return { categoryRank: 99, num: 999 };
  const upper = String(code).toUpperCase();
  const isHm = upper.startsWith('HM');
  const numMatch = upper.match(/\d+/);
  const num = numMatch ? Number(numMatch[0]) : 999;
  return { categoryRank: isHm ? 2 : 1, num };
}

function getNatureMultiplier(natureName, statName) {
  if (statName === 'hp') return 1;
  const info = NATURE_MAP[natureName || 'hardy'];
  if (!info) return 1;
  if (info.plus === statName) return 1.1;
  if (info.minus === statName) return 0.9;
  return 1;
}

function getGenerationByDex(dexId) {
  const numId = Number(dexId) || 1;
  if (numId <= 151) return 'generation-i';
  if (numId <= 251) return 'generation-ii';
  if (numId <= 386) return 'generation-iii';
  return 'generation-iv';
}

function formatGenerationLabel(gen) {
  const map = {
    'generation-i': 'Gen I (Kanto)',
    'generation-ii': 'Gen II (Johto)',
    'generation-iii': 'Gen III (Hoenn)',
    'generation-iv': 'Gen IV (Sinnoh)'
  };
  return map[gen] || gen;
}

function getHgssSprite(id, isShiny = false) {
  if (!id) return null;
  return isShiny
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-iv/heartgold-soulsilver/shiny/${id}.png`
    : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-iv/heartgold-soulsilver/${id}.png`;
}

const SHOWDOWN_BASE_FORM_MAP = {
  'deoxys-normal': 'deoxys',
  'wormadam-plant': 'wormadam',
  'giratina-altered': 'giratina',
  'shaymin-land': 'shaymin'
};

function toShowdownSlug(name) {
  if (!name) return '';
  const lower = String(name).toLowerCase().trim();
  if (SHOWDOWN_BASE_FORM_MAP[lower]) return SHOWDOWN_BASE_FORM_MAP[lower];
  return lower.replace(/[^a-z0-9]/g, '');
}

// Animação completa (sprites animados oficiais de Nintendo DS) com suporte completo a Shiny (incluindo Arceus, Celebi, etc.)
function getAnimatedPokemonSprite(id, isShiny = false, name = '') {
  const slug = toShowdownSlug(name);
  if (slug) {
    return isShiny
      ? `https://play.pokemonshowdown.com/sprites/gen5ani-shiny/${slug}.gif`
      : `https://play.pokemonshowdown.com/sprites/gen5ani/${slug}.gif`;
  }
  if (!id) return null;
  return isShiny
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/shiny/${id}.gif`
    : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/${id}.gif`;
}

function getPokeApiAnimatedSprite(id, isShiny = false) {
  if (!id) return null;
  return isShiny
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/shiny/${id}.gif`
    : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/${id}.gif`;
}

const TYPE_COLORS = {
  normal: '#a8a878',
  fire: '#f08030',
  water: '#6890f0',
  electric: '#f8d030',
  grass: '#78c850',
  ice: '#98d8d8',
  fighting: '#c03028',
  poison: '#a040a0',
  ground: '#e0c068',
  flying: '#a890f0',
  psychic: '#f85888',
  bug: '#a8b820',
  rock: '#b8a038',
  ghost: '#705898',
  dragon: '#7038f8',
  dark: '#705848',
  steel: '#b8b8d0',
  fairy: '#ee99ac'
};

function getTypeBgColor(typeName) {
  return TYPE_COLORS[String(typeName || '').toLowerCase()] || '#68a090';
}

const HGSS_TYPE_SPRITES = new Set([
  'normal',
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark'
]);

const CATEGORY_LABELS = {
  physical: 'Físico',
  special: 'Especial',
  status: 'Status'
};

function PixelShinyStar({ size = 14, className = '' }) {
  return (
    <svg
      viewBox="0 0 11 11"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={`inline-block shrink-0 align-middle ${className}`}
      aria-label="Shiny"
    >
      {/* Contorno bronze/marrom escuro */}
      <rect x="5" y="0" width="1" height="1" fill="#78350f" />
      <rect x="4" y="1" width="1" height="2" fill="#78350f" />
      <rect x="6" y="1" width="1" height="2" fill="#78350f" />
      <rect x="0" y="3" width="4" height="1" fill="#78350f" />
      <rect x="7" y="3" width="4" height="1" fill="#78350f" />
      <rect x="0" y="4" width="1" height="1" fill="#78350f" />
      <rect x="10" y="4" width="1" height="1" fill="#78350f" />
      <rect x="1" y="5" width="1" height="1" fill="#78350f" />
      <rect x="9" y="5" width="1" height="1" fill="#78350f" />
      <rect x="2" y="6" width="1" height="2" fill="#78350f" />
      <rect x="8" y="6" width="1" height="2" fill="#78350f" />
      <rect x="1" y="8" width="1" height="2" fill="#78350f" />
      <rect x="9" y="8" width="1" height="2" fill="#78350f" />
      <rect x="2" y="10" width="2" height="1" fill="#78350f" />
      <rect x="7" y="10" width="2" height="1" fill="#78350f" />
      <rect x="4" y="9" width="3" height="1" fill="#78350f" />

      {/* Corpo dourado 16-bit */}
      <rect x="5" y="1" width="1" height="8" fill="#facc15" />
      <rect x="1" y="4" width="9" height="1" fill="#facc15" />
      <rect x="2" y="5" width="7" height="1" fill="#f59e0b" />
      <rect x="3" y="6" width="5" height="2" fill="#f59e0b" />
      <rect x="2" y="8" width="2" height="2" fill="#d97706" />
      <rect x="7" y="8" width="2" height="2" fill="#d97706" />
      <rect x="4" y="8" width="3" height="1" fill="#f59e0b" />

      {/* Brilhos dourado claro / branco */}
      <rect x="5" y="2" width="1" height="3" fill="#fef08a" />
      <rect x="3" y="4" width="3" height="1" fill="#fef08a" />
      <rect x="4" y="4" width="1" height="1" fill="#ffffff" />
    </svg>
  );
}

function HgssCategoryBadge({ category }) {
  const key = String(category || '').toLowerCase();
  if (!CATEGORY_LABELS[key]) return null;

  return (
    <img
      src={`/sprites/categories/${key}.png`}
      alt={CATEGORY_LABELS[key]}
      title={CATEGORY_LABELS[key]}
      className="h-5 w-auto object-contain inline-block"
      style={{ imageRendering: 'pixelated' }}
    />
  );
}

function HgssTypeBadge({ type, size = 'sm' }) {
  const key = String(type || '').toLowerCase();
  const sizeClass = size === 'md' ? 'h-6 w-auto' : 'h-5 w-auto';

  if (HGSS_TYPE_SPRITES.has(key)) {
    return (
      <img
        src={`/sprites/types/${key}.png`}
        alt={key}
        title={key}
        className={`${sizeClass} object-contain inline-block`}
        style={{ imageRendering: 'pixelated' }}
      />
    );
  }

  return (
    <span
      style={{ backgroundColor: getTypeBgColor(key) }}
      className="px-2 py-0.5 font-pixel-title text-[8px] uppercase text-white border border-[#383430] shadow-[1px_1px_0_rgba(0,0,0,0.25)]"
    >
      {key}
    </span>
  );
}

function calcStat(statName, base, iv, ev, level, nature = 'hardy') {
  const safeBase = Number(base) || 50;
  const safeIv = Math.max(0, Math.min(31, Number(iv) || 0));
  const safeEv = Math.max(0, Math.min(252, Number(ev) || 0));
  const safeLv = Math.max(1, Math.min(100, Number(level) || 50));
  const evBonus = Math.floor(safeEv / 4);

  if (statName === 'hp') {
    return Math.floor(((2 * safeBase + safeIv + evBonus) * safeLv) / 100) + safeLv + 10;
  }

  const rawStat = Math.floor(((2 * safeBase + safeIv + evBonus) * safeLv) / 100) + 5;
  return Math.floor(rawStat * getNatureMultiplier(nature, statName));
}

const STAT_COLOR_THRESHOLDS = [50, 75, 100, 125, 150];

function getStatColorByThresholds(value, thresholds) {
  if (value < thresholds[0]) return 'bg-red-500';
  if (value < thresholds[1]) return 'bg-orange-400';
  if (value < thresholds[2]) return 'bg-amber-400';
  if (value < thresholds[3]) return 'bg-lime-400';
  if (value < thresholds[4]) return 'bg-emerald-500';
  return 'bg-cyan-400';
}

function getBaseStatStyle(baseVal) {
  const percent = Math.min(100, Math.max(2, Math.round((baseVal / 255) * 100)));
  const colorClass = getStatColorByThresholds(baseVal, STAT_COLOR_THRESHOLDS);
  return { percent, colorClass };
}

function getCurrentStatStyle(statName, currentVal, level) {
  // Escala os mesmos limiares de cor dos Base Stats (50, 75, 100, 125, 150) para o nível atual
  const scaledThresholds = STAT_COLOR_THRESHOLDS.map((baseThreshold) =>
    calcStat(statName, baseThreshold, 31, 0, level, 'hardy')
  );
  const maxValAtLevel = calcStat(statName, 255, 31, 252, level, 'hardy');
  const ratio = maxValAtLevel > 0 ? currentVal / maxValAtLevel : 0;
  const percent = Math.min(100, Math.max(2, Math.round(ratio * 100)));
  const colorClass = getStatColorByThresholds(currentVal, scaledThresholds);

  return { percent, colorClass };
}

function extractNextEvolutions(chainNode, currentSpeciesName) {
  if (!chainNode) return [];
  if (chainNode.species?.name === currentSpeciesName) {
    return (chainNode.evolves_to || []).map((evo) => evo.species?.name).filter(Boolean);
  }
  for (const child of chainNode.evolves_to || []) {
    const found = extractNextEvolutions(child, currentSpeciesName);
    if (found.length > 0) return found;
  }
  return [];
}

function buildSlotFromApiData(pokeData, existingSlot = {}) {
  const id = Number(pokeData.id_api || pokeData.id);
  const abilities = Array.isArray(pokeData.abilities) ? pokeData.abilities : [];
  const movesCatalog = normalizeMovesCatalog(
    pokeData.movesCatalog || pokeData.moves,
    pokeData.moves || []
  );
  const stats = pokeData.stats || [];

  const resolvedAbility =
    abilities.length === 1
      ? abilities[0]
      : abilities.includes(existingSlot.ability)
      ? existingSlot.ability
      : abilities[0] || '';

  return {
    id_api: id,
    name: pokeData.name,
    types: pokeData.types || [],
    abilities,
    stats,
    moves: movesCatalog.map((m) => m.name),
    movesCatalog,
    generation: getGenerationByDex(id),
    sprites: {
      hgss_normal: getHgssSprite(id, false),
      hgss_shiny: getHgssSprite(id, true),
      front_default: pokeData.sprites?.front_default || getHgssSprite(id, false)
    },
    isShiny: Boolean(existingSlot.isShiny),
    level: Math.max(1, Math.min(100, Number(existingSlot.level) || 50)),
    nature: existingSlot.nature || 'hardy',
    ability: resolvedAbility,
    selectedMoves: Array.isArray(existingSlot.selectedMoves)
      ? existingSlot.selectedMoves.slice(0, 4)
      : [],
    ivs: { ...DEFAULT_IVS, ...(existingSlot.ivs || {}) },
    evs: { ...DEFAULT_EVS, ...(existingSlot.evs || {}) },
    hasDetailedMoves: Array.isArray(pokeData.movesCatalog) && pokeData.movesCatalog.length > 0
  };
}

function EditTimeContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const timeId = searchParams.get('id');

  const [userId, setUserId] = useState(null);
  const [acessoNegado, setAcessoNegado] = useState(false);

  const [time, setTime] = useState(null);
  const [teamName, setTeamName] = useState('');
  const [editandoNome, setEditandoNome] = useState(false);
  const [slots, setSlots] = useState(Array(6).fill(null));
  const [activeSlotIndex, setActiveSlotIndex] = useState(null);
  const [levelInputValue, setLevelInputValue] = useState('50');
  const [panelMode, setPanelMode] = useState(null); // 'picker' | 'editor'
  const [editorTab, setEditorTab] = useState('geral'); // 'geral' | 'status' | 'ataques'
  const [statViewMode, setStatViewMode] = useState('atual'); // 'atual' | 'base'

  const [abilityDescriptions, setAbilityDescriptions] = useState({});
  const [loadingAbilities, setLoadingAbilities] = useState(false);

  const [tmHmInfoCache, setTmHmInfoCache] = useState({});
  const [moveMetaCache, setMoveMetaCache] = useState({});
  const [moveSearch, setMoveSearch] = useState('');
  const [moveMethodFilter, setMoveMethodFilter] = useState('all');
  const [loadingMovesCatalog, setLoadingMovesCatalog] = useState(false);

  const [catalog, setCatalog] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('dex');
  const [typeFilter, setTypeFilter] = useState('all');
  const [genFilter, setGenFilter] = useState('all');
  const [pickerShinyPreview, setPickerShinyPreview] = useState(false);

  const [loadingTime, setLoadingTime] = useState(true);
  const [syncingPokemon, setSyncingPokemon] = useState(false);
  const [savingTime, setSavingTime] = useState(false);
  const [evolutions, setEvolutions] = useState([]);
  const [feedback, setFeedback] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => {
    const storedUser =
      typeof window !== 'undefined'
        ? JSON.parse(localStorage.getItem('usuario') || 'null')
        : null;

    const activeUserId = storedUser?.id || storedUser?.uid || storedUser?.user_id || '';
    setUserId(activeUserId);
  }, []);

  useEffect(() => {
    if (userId === null) return;

    if (!timeId) {
      setLoadingTime(false);
      setErro('ID do time não informado na URL (?id=...).');
      return;
    }

    if (!userId) {
      setLoadingTime(false);
      setAcessoNegado(true);
      setErro('Você precisa estar autenticado para acessar e editar este time.');
      return;
    }

    async function fetchTime() {
      setLoadingTime(true);
      setErro('');
      setAcessoNegado(false);

      try {
        const res = await fetch(`${API_URL}/times/${encodeURIComponent(timeId)}`, {
          headers: { 'x-user-id': userId }
        });
        const data = await res.json();

        if (res.status === 403 || (data?.user_id && data.user_id !== userId)) {
          setAcessoNegado(true);
          throw new Error(data.erro || 'Acesso negado: apenas o criador pode acessar este time.');
        }

        if (!res.ok) {
          throw new Error(data.erro || 'Não foi possível carregar o time.');
        }

        setTime(data);
        setTeamName(data?.name || '');

        const initialSlots = Array(6).fill(null);
        if (Array.isArray(data.pokemons)) {
          data.pokemons.slice(0, 6).forEach((item, idx) => {
            if (item) initialSlots[idx] = buildSlotFromApiData(item, item);
          });
        }
        setSlots(initialSlots);
      } catch (err) {
        setErro(err.message);
      } finally {
        setLoadingTime(false);
      }
    }

    fetchTime();
  }, [timeId, userId]);

  useEffect(() => {
    if (acessoNegado) return;

    let cancelled = false;

    async function loadHgssDex() {
      setLoadingCatalog(true);
      try {
        const listRes = await fetch(`${POKEAPI_URL}/pokemon?limit=${HGSS_MAX_DEX}&offset=0`);
        const listData = await listRes.json();

        const baseEntries = (listData.results || []).map((item, idx) => {
          const dexId = idx + 1;
          return {
            id: dexId,
            name: item.name,
            generation: getGenerationByDex(dexId),
            types: []
          };
        });

        if (!cancelled) {
          setCatalog(baseEntries);
          setLoadingCatalog(false);
        }

        const batchSize = 40;
        for (let i = 0; i < baseEntries.length; i += batchSize) {
          if (cancelled) return;
          const batch = baseEntries.slice(i, i + batchSize);
          const detailedBatch = await Promise.all(
            batch.map(async (entry) => {
              try {
                const r = await fetch(`${POKEAPI_URL}/pokemon/${entry.id}`);
                const d = await r.json();
                return { ...entry, types: d.types.map((t) => t.type.name) };
              } catch {
                return entry;
              }
            })
          );

          if (!cancelled) {
            setCatalog((prev) => {
              const mapById = new Map(prev.map((p) => [p.id, p]));
              detailedBatch.forEach((item) => mapById.set(item.id, item));
              return Array.from(mapById.values());
            });
          }
        }
      } catch {
        if (!cancelled) {
          setErro('Falha ao carregar a Pokédex de HGSS na PokeAPI.');
          setLoadingCatalog(false);
        }
      }
    }

    loadHgssDex();
    return () => {
      cancelled = true;
    };
  }, [acessoNegado]);

  const activePokemon = activeSlotIndex !== null ? slots[activeSlotIndex] : null;

  useEffect(() => {
    if (activePokemon) {
      setLevelInputValue(String(activePokemon.level || 50));
    }
  }, [activeSlotIndex, activePokemon?.id_api, activePokemon?.level]);

  // Carrega detalhes de movimentos HGSS (nível, TM/HM, ovo, tutor + egg moves das pré-evoluções) apenas quando o slot ativo ainda não os tem
  useEffect(() => {
    if (
      acessoNegado ||
      panelMode !== 'editor' ||
      activeSlotIndex === null ||
      !activePokemon?.id_api ||
      activePokemon?.hasDetailedMoves
    ) {
      return;
    }

    let cancelled = false;
    async function loadActivePokemonMoves() {
      setLoadingMovesCatalog(true);
      try {
        const res = await fetch(
          `${POKEAPI_URL}/pokemon/${encodeURIComponent(activePokemon.id_api)}`
        );
        if (!res.ok) return;
        const pokeApiData = await res.json();

        const directHgssMoves = extractHgssMoves(pokeApiData.moves || []);
        const inheritedEggMoves = await fetchInheritedHgssEggMoves(
          pokeApiData.id || activePokemon.id_api,
          pokeApiData.species?.name || activePokemon.name
        );
        const mergedMoves = mergeEggMovesFromSpecies(directHgssMoves, inheritedEggMoves);

        if (!cancelled && mergedMoves.length > 0) {
          setSlots((prev) => {
            const next = [...prev];
            const current = next[activeSlotIndex];
            if (!current || current.id_api !== activePokemon.id_api) return prev;
            next[activeSlotIndex] = {
              ...current,
              movesCatalog: mergedMoves,
              moves: mergedMoves.map((m) => m.name),
              hasDetailedMoves: true
            };
            return next;
          });
        }
      } finally {
        if (!cancelled) setLoadingMovesCatalog(false);
      }
    }

    loadActivePokemonMoves();
    return () => {
      cancelled = true;
    };
  }, [acessoNegado, panelMode, activeSlotIndex, activePokemon?.id_api, activePokemon?.hasDetailedMoves, activePokemon?.name]);

  // Busca números de TM/HM em HGSS quando o filtro TM/HM está ativo
  useEffect(() => {
    if (
      acessoNegado ||
      panelMode !== 'editor' ||
      moveMethodFilter !== 'machine' ||
      !activePokemon?.movesCatalog?.length
    ) {
      return;
    }

    const machineMoves = activePokemon.movesCatalog.filter((m) =>
      (m.methods || []).includes('machine')
    );
    const missing = machineMoves.filter((m) => !tmHmInfoCache[m.name]);
    if (missing.length === 0) return;

    let cancelled = false;
    async function resolveTmHmNumbers() {
      const updates = {};

      await Promise.all(
        missing.map(async (mv) => {
          try {
            const moveRes = await fetch(`${POKEAPI_URL}/move/${encodeURIComponent(mv.name)}`);
            if (!moveRes.ok) {
              updates[mv.name] = { code: 'TM/HM', sortOrder: 9999 };
              return;
            }
            const moveData = await moveRes.json();
            const hgssMachineEntry = (moveData.machines || []).find(
              (item) => item.version_group?.name === 'heartgold-soulsilver'
            );

            if (!hgssMachineEntry?.machine?.url) {
              updates[mv.name] = { code: 'TM/HM', sortOrder: 9999 };
              return;
            }

            const machRes = await fetch(hgssMachineEntry.machine.url);
            if (!machRes.ok) {
              updates[mv.name] = { code: 'TM/HM', sortOrder: 9999 };
              return;
            }
            const machData = await machRes.json();
            const rawItemName = String(machData.item?.name || '').toUpperCase();
            const isHm = rawItemName.startsWith('HM');
            const digitsMatch = rawItemName.match(/\d+/);
            const digitsNum = digitsMatch ? Number(digitsMatch[0]) : 999;
            const formattedCode = digitsMatch
              ? `${isHm ? 'HM' : 'TM'}${String(digitsNum).padStart(2, '0')}`
              : isHm
              ? 'HM'
              : 'TM';

            updates[mv.name] = {
              code: formattedCode,
              sortOrder: (isHm ? 1000 : 0) + digitsNum
            };
          } catch {
            updates[mv.name] = { code: 'TM/HM', sortOrder: 9999 };
          }
        })
      );

      if (!cancelled && Object.keys(updates).length > 0) {
        setTmHmInfoCache((prev) => ({ ...prev, ...updates }));
      }
    }

    resolveTmHmNumbers();
    return () => {
      cancelled = true;
    };
  }, [acessoNegado, panelMode, moveMethodFilter, activePokemon?.movesCatalog, tmHmInfoCache]);

  // Busca descrições das habilidades do Pokémon ativo na PokéAPI
  useEffect(() => {
    if (acessoNegado || panelMode !== 'editor' || !activePokemon?.abilities?.length) {
      return;
    }

    const missingAbilities = activePokemon.abilities.filter((abName) => !abilityDescriptions[abName]);
    if (missingAbilities.length === 0) return;

    let cancelled = false;
    async function loadAbilityDescriptions() {
      setLoadingAbilities(true);
      try {
        const fetched = await Promise.all(
          missingAbilities.map(async (abName) => {
            try {
              const res = await fetch(`${POKEAPI_URL}/ability/${encodeURIComponent(abName)}`);
              if (!res.ok) return [abName, 'Descrição indisponível na PokéAPI.'];
              const data = await res.json();
              return [abName, extractAbilityDescription(data)];
            } catch {
              return [abName, 'Não foi possível carregar a descrição desta habilidade.'];
            }
          })
        );

        if (!cancelled) {
          setAbilityDescriptions((prev) => {
            const next = { ...prev };
            fetched.forEach(([abName, desc]) => {
              next[abName] = desc;
            });
            return next;
          });
        }
      } finally {
        if (!cancelled) setLoadingAbilities(false);
      }
    }

    loadAbilityDescriptions();
    return () => {
      cancelled = true;
    };
  }, [acessoNegado, panelMode, activePokemon?.abilities, abilityDescriptions]);

  useEffect(() => {
    if (acessoNegado || panelMode !== 'editor' || !activePokemon?.id_api) {
      setEvolutions([]);
      return;
    }

    let cancelled = false;
    async function loadEvolutionChain() {
      try {
        const speciesRes = await fetch(`${POKEAPI_URL}/pokemon-species/${activePokemon.id_api}`);
        const speciesData = await speciesRes.json();
        const chainUrl = speciesData.evolution_chain?.url;
        if (!chainUrl) return;

        const chainRes = await fetch(chainUrl);
        const chainData = await chainRes.json();
        const nextEvos = extractNextEvolutions(chainData.chain, speciesData.name);

        if (!cancelled) setEvolutions(nextEvos);
      } catch {
        if (!cancelled) setEvolutions([]);
      }
    }

    loadEvolutionChain();
    return () => {
      cancelled = true;
    };
  }, [acessoNegado, panelMode, activePokemon?.id_api, activePokemon?.name]);

  const availableTypes = useMemo(() => {
    const set = new Set();
    catalog.forEach((p) => (p.types || []).forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = catalog.filter((poke) => {
      const matchesQuery =
        !q ||
        poke.name.toLowerCase().includes(q) ||
        String(poke.id) === q ||
        `#${String(poke.id).padStart(3, '0')}`.includes(q);

      const matchesType = typeFilter === 'all' || (poke.types || []).includes(typeFilter);
      const matchesGen = genFilter === 'all' || poke.generation === genFilter;

      return matchesQuery && matchesType && matchesGen;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'alpha') return a.name.localeCompare(b.name);
      return a.id - b.id;
    });
  }, [catalog, searchQuery, sortBy, typeFilter, genFilter]);

  const filteredMoves = useMemo(() => {
    const catalogList = activePokemon?.movesCatalog || [];
    const q = moveSearch.trim().toLowerCase();

    const filtered = catalogList
      .map((item) => {
        const tmInfo = tmHmInfoCache[item.name];
        const parsedOrder = parseTmHmNumber(tmInfo?.code);
        return {
          ...item,
          tmHmCode: tmInfo?.code || item.tmHmCode || null,
          tmHmSortOrder:
            typeof tmInfo?.sortOrder === 'number'
              ? tmInfo.sortOrder
              : parsedOrder.categoryRank * 1000 + parsedOrder.num
        };
      })
      .filter((item) => {
        const formattedName = item.name.replaceAll('-', ' ').toLowerCase();
        const codeMatch = (item.tmHmCode || '').toLowerCase().includes(q);
        const matchesQuery =
          !q || item.name.toLowerCase().includes(q) || formattedName.includes(q) || codeMatch;

        const matchesMethod =
          moveMethodFilter === 'all' || (item.methods || []).includes(moveMethodFilter);

        return matchesQuery && matchesMethod;
      });

    return [...filtered].sort((a, b) => {
      if (moveMethodFilter === 'level-up') {
        const lvA = Number(a.level) || 0;
        const lvB = Number(b.level) || 0;
        if (lvA !== lvB) return lvA - lvB;
        return a.name.localeCompare(b.name);
      }

      if (moveMethodFilter === 'machine') {
        const ordA = Number(a.tmHmSortOrder) || 9999;
        const ordB = Number(b.tmHmSortOrder) || 9999;
        if (ordA !== ordB) return ordA - ordB;
        return a.name.localeCompare(b.name);
      }

      return a.name.localeCompare(b.name);
    });
  }, [activePokemon?.movesCatalog, moveSearch, moveMethodFilter, tmHmInfoCache]);

  // Busca tipagem, categoria (físico/especial/status), PWR e PP de cada ataque na PokéAPI
  useEffect(() => {
    if (acessoNegado || panelMode !== 'editor' || !activePokemon) return;

    const candidateNames = Array.from(
      new Set([
        ...(activePokemon.selectedMoves || []),
        ...filteredMoves.map((m) => m.name)
      ])
    );

    const missing = candidateNames.filter((name) => !moveMetaCache[name]);
    if (missing.length === 0) return;

    let cancelled = false;
    async function loadMoveDetails() {
      const batchSize = 20;
      for (let i = 0; i < missing.length; i += batchSize) {
        if (cancelled) return;
        const batch = missing.slice(i, i + batchSize);
        const updates = {};

        await Promise.all(
          batch.map(async (moveName) => {
            try {
              const res = await fetch(`${POKEAPI_URL}/move/${encodeURIComponent(moveName)}`);
              if (!res.ok) return;
              const data = await res.json();
              updates[moveName] = {
                type: data?.type?.name || null,
                damageClass: data?.damage_class?.name || null,
                power: typeof data?.power === 'number' ? data.power : null,
                accuracy: typeof data?.accuracy === 'number' ? data.accuracy : null,
                pp: typeof data?.pp === 'number' ? data.pp : null
              };
            } catch {
              // Ignora falhas pontuais de rede
            }
          })
        );

        if (!cancelled && Object.keys(updates).length > 0) {
          setMoveMetaCache((prev) => ({ ...prev, ...updates }));
        }
      }
    }

    loadMoveDetails();
    return () => {
      cancelled = true;
    };
  }, [acessoNegado, panelMode, activePokemon, filteredMoves, moveMetaCache]);

  function handleSlotClick(index) {
    if (acessoNegado) return;
    setErro('');
    setFeedback('');
    setActiveSlotIndex(index);
    setMoveSearch('');
    setMoveMethodFilter('all');
    setPanelMode(slots[index] ? 'editor' : 'picker');
  }

  async function sincronizarECarregarPokemon(nomeOuId, existingSlot = {}, isEvolution = false) {
    if (acessoNegado) return;
    setSyncingPokemon(true);
    setErro('');
    try {
      const syncRes = await fetch(`${API_URL}/pokemons/${encodeURIComponent(nomeOuId)}`, {
        method: 'POST'
      });
      const syncJson = await syncRes.json();

      if (!syncRes.ok || !syncJson.data) {
        throw new Error(syncJson.erro || 'Erro ao sincronizar Pokémon com a PokeAPI.');
      }

      const built = buildSlotFromApiData(syncJson.data, existingSlot);
      if (isEvolution && Array.isArray(existingSlot.selectedMoves)) {
        built.selectedMoves = existingSlot.selectedMoves.slice(0, 4);
      }

      setSlots((prev) => {
        const next = [...prev];
        next[activeSlotIndex] = built;
        return next;
      });
      setMoveSearch('');
      setMoveMethodFilter('all');
      setEditorTab('geral');
      setPanelMode('editor');
    } catch (err) {
      setErro(err.message);
    } finally {
      setSyncingPokemon(false);
    }
  }

  async function handleSelectFromPicker(pokeEntry) {
    if (activeSlotIndex === null || acessoNegado) return;
    await sincronizarECarregarPokemon(pokeEntry.name, { isShiny: pickerShinyPreview }, false);
  }

  function updateActiveSlot(updater) {
    if (activeSlotIndex === null || acessoNegado) return;
    setSlots((prev) => {
      const next = [...prev];
      const current = next[activeSlotIndex];
      if (!current) return prev;
      next[activeSlotIndex] =
        typeof updater === 'function' ? updater(current) : { ...current, ...updater };
      return next;
    });
  }

  function handleSelectAbility(abName) {
    if (!activePokemon) return;
    if ((activePokemon.abilities || []).length <= 1) return;
    updateActiveSlot({ ability: abName });
  }

  function handleLevelInput(rawValue) {
    const digitsOnly = String(rawValue).replace(/\D/g, '').slice(0, 3);
    setLevelInputValue(digitsOnly);
    if (digitsOnly === '') return;
    const parsed = Number(digitsOnly);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.max(1, Math.min(100, Math.floor(parsed)));
    if (parsed > 100) setLevelInputValue(String(clamped));
    updateActiveSlot({ level: clamped });
  }

  function handleLevelBlur() {
    const parsed = Number(levelInputValue);
    const clamped =
      !levelInputValue || Number.isNaN(parsed)
        ? 1
        : Math.max(1, Math.min(100, Math.floor(parsed)));
    setLevelInputValue(String(clamped));
    updateActiveSlot({ level: clamped });
  }

  function handleLevelDirectSet(newLevel) {
    const clamped = Math.max(1, Math.min(100, Math.floor(Number(newLevel) || 1)));
    setLevelInputValue(String(clamped));
    updateActiveSlot({ level: clamped });
  }

  function handleToggleMove(moveName) {
    updateActiveSlot((curr) => {
      const currentMoves = curr.selectedMoves || [];
      if (currentMoves.includes(moveName)) {
        return { ...curr, selectedMoves: currentMoves.filter((m) => m !== moveName) };
      }
      if (currentMoves.length >= 4) return curr;
      return { ...curr, selectedMoves: [...currentMoves, moveName] };
    });
  }

  function handleEvChange(statKey, rawValue) {
    const clamped = Math.max(0, Math.min(252, Number(rawValue) || 0));
    updateActiveSlot((curr) => {
      const otherEvsSum = Object.entries(curr.evs || {}).reduce((acc, [key, val]) => {
        if (key === statKey) return acc;
        return acc + (Number(val) || 0);
      }, 0);
      const allowed = Math.max(0, Math.min(clamped, 510 - otherEvsSum));

      return {
        ...curr,
        evs: { ...(curr.evs || DEFAULT_EVS), [statKey]: allowed }
      };
    });
  }

  function handleClearSingleEv(statKey) {
    updateActiveSlot((curr) => ({
      ...curr,
      evs: { ...(curr.evs || DEFAULT_EVS), [statKey]: 0 }
    }));
  }

  function handleClearAllEvs() {
    updateActiveSlot((curr) => ({
      ...curr,
      evs: { ...DEFAULT_EVS }
    }));
  }

  async function handleEvolve(targetSpeciesName) {
    if (!activePokemon || acessoNegado) return;
    await sincronizarECarregarPokemon(
      targetSpeciesName,
      {
        isShiny: activePokemon.isShiny,
        level: activePokemon.level,
        nature: activePokemon.nature,
        ability: activePokemon.ability,
        ivs: { ...DEFAULT_IVS, ...(activePokemon.ivs || {}) },
        evs: { ...DEFAULT_EVS, ...(activePokemon.evs || {}) },
        selectedMoves: [...(activePokemon.selectedMoves || [])]
      },
      true
    );
  }

  function handleClearSlot(index, e) {
    e.stopPropagation();
    if (acessoNegado) return;
    setSlots((prev) => {
      const next = [...prev];
      next[index] = null;
      return next;
    });
    if (activeSlotIndex === index) {
      setActiveSlotIndex(null);
      setPanelMode(null);
    }
  }

  async function handleSaveTeam() {
    if (!timeId || !userId || savingTime || acessoNegado) return;
    const trimmedName = teamName.trim();
    if (!trimmedName) {
      setErro('O nome do time não pode ficar vazio.');
      return;
    }

    setSavingTime(true);
    setErro('');
    setFeedback('');

    try {
      const payloadPokemons = slots.filter(Boolean).map(({ hasDetailedMoves, ...poke }) => poke);

      const res = await fetch(`${API_URL}/times/${encodeURIComponent(timeId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': userId
        },
        body: JSON.stringify({
          user_id: userId,
          name: trimmedName,
          pokemons: payloadPokemons
        })
      });

      const data = await res.json();

      if (res.status === 403) {
        setAcessoNegado(true);
        throw new Error(data.erro || 'Acesso negado: você não tem permissão para editar este time.');
      }

      if (!res.ok) {
        throw new Error(data.erro || 'Erro ao salvar alterações do time.');
      }

      setTime((prev) => (prev ? { ...prev, name: trimmedName } : prev));
      setTeamName(trimmedName);
      setEditandoNome(false);
      setFeedback('Time salvo com sucesso!');
    } catch (err) {
      setErro(err.message);
    } finally {
      setSavingTime(false);
    }
  }

  const totalEvs = activePokemon
    ? Object.values(activePokemon.evs || DEFAULT_EVS).reduce((a, b) => a + (Number(b) || 0), 0)
    : 0;

  const totalBaseStats = activePokemon
    ? (activePokemon.stats || []).reduce((acc, st) => acc + (Number(st.base) || 0), 0)
    : 0;

  const activeNatureName = activePokemon?.nature || 'hardy';
  const activeNatureInfo = NATURE_MAP[activeNatureName] || { plus: null, minus: null };
  const activeGeneration = activePokemon ? getGenerationByDex(activePokemon.id_api) : 'generation-iv';

  function closeOverlay() {
    setPanelMode(null);
    setActiveSlotIndex(null);
  }

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && !editandoNome && panelMode) {
        closeOverlay();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editandoNome, panelMode]);

  if (loadingTime) {
    return (
      <main className="hgss-page relative h-dvh w-full overflow-hidden flex flex-col p-4 sm:p-6">
        <HgssPcBackground />
        <div className="relative z-10 mx-auto w-full max-w-7xl flex-1 flex flex-col justify-between gap-4 animate-pulse">
          <div className="hgss-pc-topbar h-16 shrink-0" />
          <div className="flex-1 flex items-center">
            <div className="w-full grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="hgss-pc-slot h-44 sm:h-64 opacity-85" />
              ))}
            </div>
          </div>
          <div className="h-8" />
        </div>
      </main>
    );
  }

  const filledCount = slots.filter(Boolean).length;

  return (
    <main className="hgss-page relative h-dvh w-full overflow-hidden flex flex-col px-3 py-3 sm:px-6 sm:py-5">
      {/* Fundo animado 16-bit minimalista do PC de Bill (HGSS) */}
      <HgssPcBackground />

      {/* HERO CONTAINER (ZERO SCROLL NA PÁGINA PRINCIPAL) */}
      <div className="relative z-10 mx-auto w-full max-w-7xl flex-1 min-h-0 flex flex-col justify-between gap-3 sm:gap-5">
        {/* TOP PC COMMAND BAR */}
        <header className="hgss-pc-topbar shrink-0 px-3.5 py-2.5 sm:px-5 sm:py-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-4">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={() => router.push('/home')}
              className="hgss-pc-btn-cream px-3 py-1.5 sm:py-2 font-pixel-title text-[9px] sm:text-[10px] uppercase cursor-pointer shrink-0"
            >
              ← EXIT
            </button>
            <div className="flex-1 min-w-0">
              <label
                htmlFor="team-name-input"
                className="font-pixel-title text-[8px] sm:text-[9px] tracking-widest uppercase flex items-center gap-1.5 text-[#585450]"
              >
                <span>EDITOR •</span>
                <span className="text-[#c27803]">HG</span>
                <span className="text-[#475569]">SS</span>
              </label>
              {acessoNegado ? (
                <h1 className="font-pixel-title text-xs sm:text-base text-[#262432] mt-0.5">
                  ACESSO RESTRITO
                </h1>
              ) : editandoNome ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <input
                    id="team-name-input"
                    type="text"
                    maxLength={40}
                    autoFocus
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && teamName.trim()) {
                        setEditandoNome(false);
                      } else if (e.key === 'Escape') {
                        setTeamName(time?.name || '');
                        setEditandoNome(false);
                      }
                    }}
                    placeholder="Nome do time..."
                    className="hgss-pc-control w-full max-w-[200px] sm:max-w-xs px-2 py-0.5 font-pixel-title text-xs text-[#262432]"
                  />
                  <button
                    type="button"
                    disabled={!teamName.trim()}
                    onClick={() => setEditandoNome(false)}
                    title="Confirmar nome"
                    className="hgss-btn-emerald px-2 py-1 font-pixel-title text-[8px] uppercase cursor-pointer disabled:opacity-40"
                  >
                    ✓
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTeamName(time?.name || '');
                      setEditandoNome(false);
                    }}
                    title="Cancelar edição"
                    className="hgss-pc-btn-cream px-2 py-1 font-pixel-title text-[8px] uppercase cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <h1 className="font-pixel-title text-xs sm:text-base text-[#262432] truncate">
                    {teamName || time?.name || 'EDITAR TIME'}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setEditandoNome(true)}
                    title="Editar nome do time"
                    className="hgss-pc-btn-cream px-2 py-0.5 font-pixel-title text-[8px] uppercase cursor-pointer"
                  >
                    ✎ Editar
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {!acessoNegado && (
              <span className="hidden md:inline-flex items-center gap-1.5 hgss-pc-strip px-2.5 py-1.5 font-pixel-title text-[9px] text-[#383430]">
                PARTY: <strong className="text-[#c27803]">{filledCount}/6</strong>
              </span>
            )}
            {!acessoNegado && (
              <button
                type="button"
                disabled={savingTime}
                onClick={handleSaveTeam}
                className="hgss-pc-btn-red w-full sm:w-auto px-4 sm:px-5 py-2 font-pixel-title text-[9px] sm:text-xs uppercase tracking-wider disabled:opacity-50 cursor-pointer"
              >
                {savingTime ? 'SALVANDO...' : 'SALVAR TIME'}
              </button>
            )}
          </div>
        </header>

        {/* TOASTS FLUTUANTES DE ERRO / FEEDBACK */}
        {(erro || feedback) && !acessoNegado && (
          <div className="shrink-0">
            {erro && (
              <div role="alert" className="hgss-error-box px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-pixel-title text-[10px] bg-[#dc2626] text-white px-1.5 py-0.5 border-2 border-[#7f1d1d] shrink-0">
                    !
                  </span>
                  <p className="font-pixel-body text-lg sm:text-xl leading-tight truncate">{erro}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setErro('')}
                  className="font-pixel-title text-[9px] text-[#7f1d1d] cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}
            {feedback && (
              <div role="status" className="hgss-success-box px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-pixel-title text-[10px] bg-[#16a34a] text-white px-1.5 py-0.5 border-2 border-[#14532d] shrink-0">
                    ✓
                  </span>
                  <p className="font-pixel-body text-lg sm:text-xl leading-tight truncate">{feedback}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFeedback('')}
                  className="font-pixel-title text-[9px] text-[#14532d] cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        )}

        {/* CENTRO HERO: 6 SLOTS DO TIME */}
        {acessoNegado ? (
          <div className="flex-1 flex items-center justify-center">
            <section className="hgss-pc-panel p-6 sm:p-8 text-center space-y-5 max-w-xl w-full">
              <h2 className="font-pixel-title text-sm sm:text-base text-[#b91c1c]">
                VOCÊ NÃO TEM ACESSO A ESTE TIME
              </h2>
              <p className="font-pixel-body text-xl sm:text-2xl text-[#383430]">
                {erro || 'Apenas o usuário que criou este time pode visualizá-lo ou editá-lo.'}
              </p>
              <button
                type="button"
                onClick={() => router.push('/home')}
                className="hgss-pc-btn-cream px-5 py-2.5 font-pixel-title text-[10px] uppercase cursor-pointer"
              >
                Voltar para Meus Times
              </button>
            </section>
          </div>
        ) : (
          <section className="flex-1 min-h-0 flex flex-col justify-center gap-3 sm:gap-5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
              {slots.map((poke, idx) => {
                const isSelected = activeSlotIndex === idx;

                if (!poke) {
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setEditorTab('geral');
                        handleSlotClick(idx);
                      }}
                      className={`hgss-pc-slot-empty flex min-h-[140px] sm:min-h-[220px] lg:min-h-[290px] flex-col items-center justify-center gap-2 p-3 text-center cursor-pointer ${
                        isSelected ? 'ring-4 ring-[#e05058] bg-[#fffef5]' : ''
                      }`}
                    >
                      <span className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center bg-[#e05058] border-2 border-[#583034] shadow-[inset_0_2px_0_#f4848a,0_3px_0_#383430] font-pixel-title text-base sm:text-lg text-white">
                        +
                      </span>
                      <span className="font-pixel-title text-[9px] sm:text-[10px] uppercase tracking-wider text-[#383430]">
                        SLOT {idx + 1}
                      </span>
                      <span className="font-pixel-body text-base sm:text-lg text-[#585450] leading-tight">
                        Abrir PC Box
                      </span>
                    </button>
                  );
                }

                const animatedSpriteUrl = getAnimatedPokemonSprite(
                  poke.id_api,
                  Boolean(poke.isShiny),
                  poke.name
                );
                const fallbackAnimUrl = getPokeApiAnimatedSprite(
                  poke.id_api,
                  Boolean(poke.isShiny)
                );
                const fallbackHgssUrl = getHgssSprite(poke.id_api, Boolean(poke.isShiny));

                return (
                  <div
                    key={idx}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setEditorTab('geral');
                      handleSlotClick(idx);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setEditorTab('geral');
                        handleSlotClick(idx);
                      }
                    }}
                    className={`hgss-pc-slot flex min-h-[140px] sm:min-h-[220px] lg:min-h-[290px] flex-col justify-between p-2.5 sm:p-3 cursor-pointer ${
                      isSelected ? 'hgss-pc-slot-active' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="bg-[#ebe5cf] border-2 border-[#787266] px-1.5 py-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#383430]">
                        Lv.{poke.level || 50}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleClearSlot(idx, e)}
                        title="Remover do slot"
                        className="bg-[#f2ecd6] border-2 border-[#787266] px-1.5 py-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#787266] hover:bg-[#e05058] hover:text-white hover:border-[#583034] transition-colors cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>

                    {/* Sprite animado completo do Pokémon no time */}
                    <div className="flex flex-col items-center text-center my-0.5 sm:my-1">
                      <div className="flex h-16 w-16 sm:h-24 sm:w-24 lg:h-28 lg:w-28 items-center justify-center">
                        {animatedSpriteUrl && (
                          <img
                            src={animatedSpriteUrl}
                            alt={poke.name}
                            onError={(e) => {
                              const step = Number(e.currentTarget.dataset.fb || 0);
                              if (step === 0 && fallbackAnimUrl) {
                                e.currentTarget.dataset.fb = '1';
                                e.currentTarget.src = fallbackAnimUrl;
                              } else if (step <= 1 && fallbackHgssUrl) {
                                e.currentTarget.dataset.fb = '2';
                                e.currentTarget.src = fallbackHgssUrl;
                              }
                            }}
                            className="h-14 w-14 sm:h-20 sm:w-20 lg:h-24 lg:w-24 object-contain"
                            style={{ imageRendering: 'pixelated' }}
                          />
                        )}
                      </div>
                      <p className="mt-0.5 font-pixel-title text-[9px] sm:text-[10px] capitalize text-[#262432] flex items-center justify-center gap-1 max-w-full">
                        <span className="truncate">{poke.name}</span>
                        {poke.isShiny && <PixelShinyStar size={12} />}
                      </p>
                      <p className="hidden sm:block font-pixel-body text-base capitalize text-[#686258] truncate max-w-full leading-tight">
                        {poke.ability ? poke.ability.replaceAll('-', ' ') : 'Sem habilidade'}
                      </p>
                    </div>

                    {/* Mini quadro de movimentos (visível em telas maiores para manter zero scroll no mobile) */}
                    <div className="hidden sm:block mt-1 bg-[#ebe5cf] border-2 border-[#888274] p-1.5">
                      <ul className="space-y-0.5 font-pixel-body text-sm lg:text-base capitalize text-[#383430] leading-tight">
                        {(poke.selectedMoves || []).slice(0, 4).map((move) => (
                          <li key={move} className="truncate">
                            ▸ {move.replaceAll('-', ' ')}
                          </li>
                        ))}
                        {(!poke.selectedMoves || poke.selectedMoves.length === 0) && (
                          <li className="text-[#787266]">Sem movimentos</li>
                        )}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* BARRA INFERIOR DE ORIENTAÇÃO DO HERO */}
        {!acessoNegado && (
          <footer className="shrink-0 flex items-center justify-center">
            <div className="hgss-pc-topbar px-4 py-2 text-center">
              <p className="font-pixel-title text-[8px] sm:text-[10px] text-[#383430] tracking-wider flex items-center justify-center gap-2">
                <span className="hgss-cursor text-[#e05058]">▶</span>
                <span>SELECIONE UM SLOT PARA ABRIR O PC BOX OU EDITAR O POKÉMON</span>
              </p>
            </div>
          </footer>
        )}
      </div>

      {/* OVERLAY 1: SINCRONIZANDO POKÉMON */}
      {syncingPokemon && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1830]/65 backdrop-blur-[2px] p-4">
          <div className="hgss-pc-panel px-6 py-5 text-center max-w-sm w-full">
            <p className="font-pixel-title text-xs text-[#c27803] hgss-blink">
              SINCRONIZANDO POKÉMON NO PC DE BILL...
            </p>
          </div>
        </div>
      )}

      {/* OVERLAY 2: CARD SOBREPOSTO DO PC BOX PICKER */}
      {!syncingPokemon && panelMode === 'picker' && activeSlotIndex !== null && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#0a1830]/65 backdrop-blur-[2px] p-3 sm:p-5"
          onClick={closeOverlay}
        >
          <section
            onClick={(e) => e.stopPropagation()}
            className="hgss-pc-panel w-full max-w-5xl max-h-[90dvh] flex flex-col p-3.5 sm:p-5 gap-3 sm:gap-4 overflow-hidden"
          >
            {/* Banner Scenic Meadow ("BOX 3" header) */}
            <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlotIndex((prev) => (prev === null ? 0 : (prev + 5) % 6))
                  }
                  title="Slot anterior"
                  aria-label="Slot anterior"
                  className="hgss-pc-btn-cream px-2.5 sm:px-3 py-2 font-pixel-title text-[9px] sm:text-[10px] cursor-pointer shrink-0"
                >
                  ◀
                </button>
                <div className="hgss-pc-box-banner flex-1 px-2.5 sm:px-4 py-2 text-center min-w-0">
                  <h2 className="font-pixel-title text-[10px] sm:text-sm text-white tracking-wider truncate uppercase">
                    BOX HGSS • SLOT {activeSlotIndex + 1}
                    {slots[activeSlotIndex]?.name ? ` (${slots[activeSlotIndex].name})` : ''}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlotIndex((prev) => (prev === null ? 0 : (prev + 1) % 6))
                  }
                  title="Próximo slot"
                  aria-label="Próximo slot"
                  className="hgss-pc-btn-cream px-2.5 sm:px-3 py-2 font-pixel-title text-[9px] sm:text-[10px] cursor-pointer shrink-0"
                >
                  ▶
                </button>
              </div>

              <button
                type="button"
                onClick={closeOverlay}
                className="hgss-pc-btn-cream w-full sm:w-auto px-4 py-2 font-pixel-title text-[10px] uppercase cursor-pointer"
              >
                ✕ Fechar
              </button>
            </div>

            {/* Filtros do PC Box */}
            <div className="shrink-0 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nome ou nº Dex..."
                className="hgss-pc-control px-3 py-1.5 lg:col-span-2"
              />

              <button
                type="button"
                onClick={() => setSortBy((prev) => (prev === 'dex' ? 'alpha' : 'dex'))}
                className="hgss-pc-btn-cream px-3 py-1.5 font-pixel-title text-[9px] uppercase cursor-pointer"
              >
                Ordem: {sortBy === 'dex' ? '#001–#493' : 'A–Z'}
              </button>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="hgss-pc-control px-2.5 py-1.5 capitalize"
              >
                <option value="all">Tipagem: Todas</option>
                {availableTypes.map((typeName) => (
                  <option key={typeName} value={typeName}>
                    {typeName}
                  </option>
                ))}
              </select>

              <select
                value={genFilter}
                onChange={(e) => setGenFilter(e.target.value)}
                className="hgss-pc-control px-2.5 py-1.5"
              >
                <option value="all">Geração: Todas (HGSS)</option>
                <option value="generation-i">Gen I (Kanto)</option>
                <option value="generation-ii">Gen II (Johto)</option>
                <option value="generation-iii">Gen III (Hoenn)</option>
                <option value="generation-iv">Gen IV (Sinnoh)</option>
              </select>
            </div>

            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-pixel-body text-lg sm:text-xl text-[#383430] cursor-pointer">
                <input
                  type="checkbox"
                  checked={pickerShinyPreview}
                  onChange={(e) => setPickerShinyPreview(e.target.checked)}
                  className="h-4 w-4 accent-[#e05058]"
                />
                <span className="inline-flex items-center gap-1.5">
                  <span>Pré-visualizar sprites Shiny</span>
                  <PixelShinyStar size={15} />
                </span>
              </label>
              <span className="font-pixel-title text-[9px] sm:text-[10px] text-[#585450]">
                {loadingCatalog ? 'CARREGANDO DEX...' : `${filteredCatalog.length} POKÉMON`}
              </span>
            </div>

            {/* Grade Verde Gramado do PC Box (scroll apenas interno dentro do card) */}
            <div className="hgss-pc-box-grass flex-1 min-h-0 p-2.5 sm:p-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {filteredCatalog.map((poke) => (
                  <div
                    key={poke.id}
                    className="hgss-pc-box-cell flex flex-col items-center justify-between gap-2 p-2.5 sm:p-3 text-center"
                  >
                    <span className="font-pixel-title text-[9px] text-[#686258]">
                      No.{String(poke.id).padStart(3, '0')}
                    </span>
                    <img
                      src={getHgssSprite(poke.id, pickerShinyPreview)}
                      alt={poke.name}
                      loading="lazy"
                      className="h-16 w-16 sm:h-20 sm:w-20 object-contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                    <div className="w-full">
                      <p className="font-pixel-title text-[10px] capitalize text-[#262432] truncate">
                        {poke.name}
                      </p>
                      <div className="mt-1 flex flex-wrap justify-center gap-1">
                        {(poke.types || []).map((t) => (
                          <HgssTypeBadge key={t} type={t} size="sm" />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectFromPicker(poke)}
                      className="hgss-pc-btn-red mt-1 w-full py-1.5 px-2 font-pixel-title text-[8px] uppercase cursor-pointer"
                    >
                      Selecionar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* OVERLAY 3: CARD SOBREPOSTO DE EDIÇÃO DO POKÉMON (COM ABAS ESTILO DS) */}
      {!syncingPokemon && panelMode === 'editor' && activePokemon && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#0a1830]/65 backdrop-blur-[2px] p-2.5 sm:p-5"
          onClick={closeOverlay}
        >
          <section
            onClick={(e) => e.stopPropagation()}
            className="hgss-pc-panel w-full max-w-5xl max-h-[92dvh] flex flex-col p-3.5 sm:p-5 gap-3 sm:gap-4 overflow-hidden"
          >
            {/* Cabeçalho Compacto do Card Sobreposto (Summary + Ações + Fechar) */}
            <div className="shrink-0 flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b-3 border-[#c8c0a8] pb-3">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div className="flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center shrink-0">
                  <img
                    key={`${activePokemon.id_api}-${Boolean(activePokemon.isShiny)}`}
                    src={getAnimatedPokemonSprite(
                      activePokemon.id_api,
                      Boolean(activePokemon.isShiny),
                      activePokemon.name
                    )}
                    alt={activePokemon.name}
                    onError={(e) => {
                      const step = Number(e.currentTarget.dataset.fb || 0);
                      const fbAnim = getPokeApiAnimatedSprite(
                        activePokemon.id_api,
                        Boolean(activePokemon.isShiny)
                      );
                      const fbHgss = getHgssSprite(
                        activePokemon.id_api,
                        Boolean(activePokemon.isShiny)
                      );
                      if (step === 0 && fbAnim) {
                        e.currentTarget.dataset.fb = '1';
                        e.currentTarget.src = fbAnim;
                      } else if (step <= 1 && fbHgss) {
                        e.currentTarget.dataset.fb = '2';
                        e.currentTarget.src = fbHgss;
                      }
                    }}
                    className="h-18 w-18 sm:h-22 sm:w-22 object-contain"
                    style={{ imageRendering: 'pixelated' }}
                  />
                </div>

                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="hgss-pc-strip px-2 py-0.5 font-pixel-title text-[9px] text-[#585450]">
                      No.{String(activePokemon.id_api).padStart(3, '0')}
                    </span>
                    <h2 className="font-pixel-title text-xs sm:text-base uppercase text-[#262432] inline-flex items-center gap-1.5">
                      <span>{activePokemon.name}</span>
                      {activePokemon.isShiny && <PixelShinyStar size={15} />}
                    </h2>
                    <span className="bg-[#ebe5cf] border border-[#888274] px-1.5 py-0.5 font-pixel-title text-[8px] text-[#585450]">
                      Lv.{activePokemon.level || 50}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(activePokemon.types || []).map((type) => (
                      <HgssTypeBadge key={type} type={type} size="md" />
                    ))}
                    <span className="font-pixel-body text-lg text-[#686258] ml-1">
                      {formatGenerationLabel(activeGeneration)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Ações Rápidas */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {evolutions.map((evoName) => (
                  <button
                    key={evoName}
                    type="button"
                    onClick={() => handleEvolve(evoName)}
                    className="hgss-pc-btn-red px-3 py-1.5 font-pixel-title text-[9px] uppercase cursor-pointer"
                  >
                    ▶ Evoluir p/ {evoName}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPanelMode('picker')}
                  className="hgss-pc-btn-cream px-3 py-1.5 font-pixel-title text-[9px] uppercase cursor-pointer"
                >
                  Trocar
                </button>
                <button
                  type="button"
                  onClick={closeOverlay}
                  className="hgss-pc-btn-cream px-3 py-1.5 font-pixel-title text-[9px] uppercase cursor-pointer"
                >
                  ✕ Fechar
                </button>
              </div>
            </div>

            {/* ABAS ESTILO NINTENDO DS SUMMARY (GERAL | STATUS | ATAQUES) */}
            <div className="shrink-0 grid grid-cols-3 gap-2">
              {[
                { id: 'geral', label: 'GERAL' },
                { id: 'status', label: 'STATUS & EV/IV' },
                { id: 'ataques', label: `ATAQUES (${(activePokemon.selectedMoves || []).length}/4)` }
              ].map((tab) => {
                const isActiveTab = editorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEditorTab(tab.id)}
                    className={`py-2 px-2 font-pixel-title text-[8px] sm:text-[10px] uppercase cursor-pointer ${
                      isActiveTab ? 'hgss-pc-btn-red' : 'hgss-pc-btn-cream'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* CONTEÚDO DA ABA ATIVA DENTRO DO CARD SOBREPOSTO */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-4">
              {/* ABA 1: GERAL (Shiny, Nível, Habilidades) */}
              {editorTab === 'geral' && (
                <>
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                    <div className="hgss-pc-subpanel p-3.5 sm:p-4">
                      <label className="block font-pixel-title text-[10px] uppercase text-[#585450]">
                        Variação Shiny
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveSlot((curr) => ({ ...curr, isShiny: !curr.isShiny }))
                        }
                        className={`mt-3 w-full px-3 py-2.5 font-pixel-title text-[10px] uppercase flex items-center justify-center gap-2 cursor-pointer ${
                          activePokemon.isShiny ? 'hgss-btn-primary' : 'hgss-pc-btn-cream'
                        }`}
                      >
                        {activePokemon.isShiny ? (
                          <>
                            <PixelShinyStar size={15} />
                            <span>Shiny Ativado</span>
                          </>
                        ) : (
                          'Normal (Clique p/ Shiny)'
                        )}
                      </button>
                    </div>

                    <div className="hgss-pc-subpanel p-3.5 sm:p-4">
                      <div className="flex items-center justify-between gap-3">
                        <label
                          htmlFor="poke-level-input"
                          className="font-pixel-title text-[10px] uppercase text-[#585450]"
                        >
                          Nível (1–100)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="font-pixel-title text-[10px] text-[#585450]">Lv.</span>
                          <input
                            id="poke-level-input"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={3}
                            value={levelInputValue}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => handleLevelInput(e.target.value)}
                            onBlur={handleLevelBlur}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.currentTarget.blur();
                            }}
                            className="hgss-pc-control w-16 px-2 py-1 text-center font-pixel-title text-xs text-[#262432]"
                            style={{ fontFamily: 'var(--font-pixel-title), monospace', fontSize: '0.75rem' }}
                          />
                        </div>
                      </div>
                      <input
                        aria-label="Controle deslizante de nível"
                        type="range"
                        min={1}
                        max={100}
                        value={activePokemon.level || 50}
                        onChange={(e) => handleLevelDirectSet(e.target.value)}
                        className="mt-3 w-full accent-[#e05058] cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Habilidades HGSS */}
                  <div className="hgss-pc-subpanel p-3.5 sm:p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-pixel-title text-[10px] sm:text-xs uppercase text-[#383430]">
                        Habilidades
                      </h3>
                      {loadingAbilities && (
                        <span className="font-pixel-body text-lg text-[#c27803]">
                          Carregando descrições...
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {(activePokemon.abilities || []).map((abName) => {
                        const hasSingleAbility = (activePokemon.abilities || []).length === 1;
                        const isSelectedAbility =
                          hasSingleAbility || activePokemon.ability === abName;
                        const descText = abilityDescriptions[abName] || 'Carregando descrição...';

                        return (
                          <div
                            key={abName}
                            onClick={() => handleSelectAbility(abName)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => e.key === 'Enter' && handleSelectAbility(abName)}
                            className={`p-3 border-2 transition-all duration-150 ${
                              isSelectedAbility
                                ? 'bg-[#fffef5] border-[#d03840] shadow-[inset_0_2px_0_#ffffff,3px_3px_0_rgba(208,56,64,0.2)]'
                                : 'bg-[#ebe5cf] border-[#888274] hover:bg-[#f8f4e0]'
                            } ${hasSingleAbility ? 'cursor-default' : 'cursor-pointer'}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-pixel-title text-[10px] capitalize text-[#262432]">
                                {abName.replaceAll('-', ' ')}
                              </span>
                              {hasSingleAbility ? (
                                <span className="bg-[#f59e0b] text-white border border-[#583034] px-1.5 py-0.5 font-pixel-title text-[8px]">
                                  ÚNICA
                                </span>
                              ) : (
                                isSelectedAbility && (
                                  <span className="bg-[#e05058] text-white border border-[#583034] px-1.5 py-0.5 font-pixel-title text-[8px]">
                                    ATIVA
                                  </span>
                                )
                              )}
                            </div>
                            <p className="mt-1.5 font-pixel-body text-lg sm:text-xl leading-snug text-[#4a4640]">
                              {descText}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* ABA 2: STATUS, NATUREZA, IVs & EVs */}
              {editorTab === 'status' && (
                <div className="hgss-pc-subpanel p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#c8c0a8] pb-2.5">
                    <div>
                      <h3 className="font-pixel-title text-[10px] sm:text-xs uppercase text-[#262432]">
                        {statViewMode === 'base'
                          ? 'STATUS BASE (POKÉAPI)'
                          : `STATUS ATUAL (LV. ${activePokemon.level || 50})`}
                      </h3>
                      <p className="font-pixel-body text-lg sm:text-xl text-[#585450]">
                        {statViewMode === 'base'
                          ? `Total Base (BST): ${totalBaseStats}`
                          : `Nível ${activePokemon.level || 50} • Base BST: ${totalBaseStats}`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setStatViewMode((prev) => (prev === 'base' ? 'atual' : 'base'))
                        }
                        className="hgss-pc-btn-cream px-2.5 py-1.5 font-pixel-title text-[8px] sm:text-[9px] uppercase cursor-pointer"
                      >
                        {statViewMode === 'base'
                          ? `Ver Atual (Lv.${activePokemon.level || 50})`
                          : 'Ver Base'}
                      </button>

                      {statViewMode === 'atual' && (
                        <>
                          <button
                            type="button"
                            onClick={handleClearAllEvs}
                            disabled={totalEvs === 0}
                            className="hgss-pc-btn-red px-2.5 py-1.5 font-pixel-title text-[8px] sm:text-[9px] uppercase disabled:opacity-40 cursor-pointer"
                          >
                            Limpar EVs
                          </button>
                          <span className="hgss-pc-strip px-2 py-1 font-pixel-title text-[8px] sm:text-[9px] text-[#383430]">
                            EVs: <strong className="text-[#c27803]">{totalEvs}</strong>/510
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {statViewMode === 'atual' && (
                    <div className="hgss-pc-strip p-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="poke-nature"
                          className="font-pixel-title text-[9px] sm:text-[10px] uppercase text-[#383430]"
                        >
                          NATURE
                        </label>
                        <select
                          id="poke-nature"
                          value={activeNatureName}
                          onChange={(e) => updateActiveSlot({ nature: e.target.value })}
                          className="hgss-pc-control px-2.5 py-0.5 capitalize"
                        >
                          {NATURES.map(([natName]) => (
                            <option key={natName} value={natName}>
                              {natName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 font-pixel-body text-lg sm:text-xl">
                        {activeNatureInfo.plus ? (
                          <span>
                            Favorecido (+10%):{' '}
                            <strong className="text-[#1d4ed8]">
                              {STAT_LABELS[activeNatureInfo.plus]}
                            </strong>
                          </span>
                        ) : (
                          <span className="text-[#686258]">Natureza neutra</span>
                        )}
                        {activeNatureInfo.minus && (
                          <span>
                            Prejudicado (-10%):{' '}
                            <strong className="text-[#dc2626]">
                              {STAT_LABELS[activeNatureInfo.minus]}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {(activePokemon.stats || []).map((st) => {
                      const key = st.name;
                      const baseVal = Number(st.base) || 0;
                      const ivVal = activePokemon.ivs?.[key] ?? 31;
                      const evVal = activePokemon.evs?.[key] ?? 0;
                      const currentLevel = activePokemon.level || 50;
                      const computed = calcStat(
                        key,
                        baseVal,
                        ivVal,
                        evVal,
                        currentLevel,
                        activeNatureName
                      );

                      const isBaseMode = statViewMode === 'base';
                      const displayedValue = isBaseMode ? baseVal : computed;

                      const { percent: barPercent, colorClass } = isBaseMode
                        ? getBaseStatStyle(baseVal)
                        : getCurrentStatStyle(key, computed, currentLevel);

                      const isBoosted = !isBaseMode && activeNatureInfo.plus === key;
                      const isLowered = !isBaseMode && activeNatureInfo.minus === key;

                      const statNameColorClass = isBoosted
                        ? 'text-[#1d4ed8]'
                        : isLowered
                        ? 'text-[#dc2626]'
                        : 'text-[#262432]';

                      return (
                        <div
                          key={key}
                          className="grid grid-cols-1 gap-2 bg-[#fcfaf0] border-2 border-[#9c9480] p-2.5 lg:grid-cols-12 lg:items-center"
                        >
                          <div className="flex items-center gap-1.5 lg:col-span-2">
                            <span
                              className={`font-pixel-title text-[9px] sm:text-[10px] uppercase ${statNameColorClass}`}
                            >
                              {STAT_LABELS[key] || key}
                            </span>
                            {isBoosted && (
                              <span className="font-pixel-title text-[9px] text-[#1d4ed8]">▲</span>
                            )}
                            {isLowered && (
                              <span className="font-pixel-title text-[9px] text-[#dc2626]">▼</span>
                            )}
                          </div>

                          <div
                            className={`flex items-center gap-2 sm:gap-3 ${
                              isBaseMode ? 'lg:col-span-10' : 'lg:col-span-6'
                            }`}
                          >
                            <span className="w-9 sm:w-11 text-right font-pixel-title text-[10px] sm:text-xs text-[#262432]">
                              {displayedValue}
                            </span>
                            <div className="h-3.5 flex-1 overflow-hidden bg-[#d6ceb6] border-2 border-[#585450]">
                              <div
                                style={{ width: `${barPercent}%` }}
                                className={`h-full transition-all duration-300 ${colorClass}`}
                              />
                            </div>
                            <span className="w-11 sm:w-14 text-right font-pixel-title text-[8px] text-[#686258]">
                              {isBaseMode ? 'BASE' : `LV.${currentLevel}`}
                            </span>
                          </div>

                          {!isBaseMode && (
                            <div className="grid grid-cols-2 gap-2 lg:col-span-4">
                              <label className="space-y-0.5 font-pixel-title text-[8px] text-[#585450]">
                                <span>IV (0–31)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={31}
                                  value={ivVal}
                                  onChange={(e) =>
                                    updateActiveSlot((curr) => ({
                                      ...curr,
                                      ivs: {
                                        ...(curr.ivs || DEFAULT_IVS),
                                        [key]: Math.max(0, Math.min(31, Number(e.target.value) || 0))
                                      }
                                    }))
                                  }
                                  className="hgss-pc-control w-full px-2 py-0.5"
                                />
                              </label>

                              <div className="space-y-0.5 font-pixel-title text-[8px] text-[#585450]">
                                <div className="flex items-center justify-between gap-1">
                                  <span>EV (0–252)</span>
                                  <button
                                    type="button"
                                    onClick={() => handleClearSingleEv(key)}
                                    disabled={evVal === 0}
                                    title={`Limpar EV de ${STAT_LABELS[key] || key}`}
                                    className="text-[#dc2626] hover:underline disabled:opacity-30 cursor-pointer"
                                  >
                                    Limpar
                                  </button>
                                </div>
                                <input
                                  type="number"
                                  min={0}
                                  max={252}
                                  value={evVal}
                                  onChange={(e) => handleEvChange(key, e.target.value)}
                                  className="hgss-pc-control w-full px-2 py-0.5"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ABA 3: ATAQUES (4 Slots + Filtros + Lista) */}
              {editorTab === 'ataques' && (
                <div className="hgss-pc-subpanel p-3.5 sm:p-4 space-y-3">
                  {/* 4 Slots de Movimentos Selecionados */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, mIdx) => {
                      const chosenMove = (activePokemon.selectedMoves || [])[mIdx];
                      const chosenMeta = chosenMove ? moveMetaCache[chosenMove] : null;
                      const chosenType = chosenMeta?.type || null;
                      const chosenColor = chosenType ? getTypeBgColor(chosenType) : null;

                      return (
                        <div
                          key={mIdx}
                          style={
                            chosenColor
                              ? {
                                  borderTopColor: chosenColor,
                                  borderRightColor: chosenColor,
                                  borderBottomColor: chosenColor,
                                  borderLeftColor: chosenColor,
                                  borderLeftWidth: '6px',
                                  backgroundColor: `${chosenColor}20`
                                }
                              : undefined
                          }
                          className="flex items-center justify-between gap-2 bg-[#fcfaf0] border-2 border-[#585450] px-2.5 py-1.5 shadow-[inset_0_2px_0_rgba(255,255,255,0.75)] transition-colors"
                        >
                          {chosenMove ? (
                            <>
                              <div className="min-w-0 flex flex-col gap-1">
                                <span className="truncate font-pixel-title text-[9px] capitalize text-[#262432]">
                                  {chosenMove.replaceAll('-', ' ')}
                                </span>
                                <div className="flex flex-wrap items-center gap-1">
                                  {chosenType && <HgssTypeBadge type={chosenType} size="sm" />}
                                  {chosenMeta?.damageClass && (
                                    <HgssCategoryBadge category={chosenMeta.damageClass} />
                                  )}
                                </div>
                                {chosenMeta && (
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-pixel-title text-[7px] text-[#4a4640]">
                                    <span>PWR {chosenMeta.power ?? '—'}</span>
                                    <span>
                                      ACC {chosenMeta.accuracy !== null ? `${chosenMeta.accuracy}%` : '—'}
                                    </span>
                                    <span>PP {chosenMeta.pp ?? '—'}</span>
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleToggleMove(chosenMove)}
                                title="Remover movimento"
                                className="shrink-0 font-pixel-title text-[9px] text-[#585450] hover:text-[#dc2626] cursor-pointer"
                              >
                                ✕
                              </button>
                            </>
                          ) : (
                            <span className="font-pixel-body text-lg text-[#8c8676]">
                              Ataque {mIdx + 1} vazio
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Busca e Filtro de Movimentos */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      value={moveSearch}
                      onChange={(e) => setMoveSearch(e.target.value)}
                      placeholder="Buscar movimento ou TM/HM..."
                      className="hgss-pc-control px-3 py-1 sm:col-span-2"
                    />

                    <select
                      value={moveMethodFilter}
                      onChange={(e) => setMoveMethodFilter(e.target.value)}
                      className="hgss-pc-control px-2.5 py-1"
                    >
                      <option value="all">Todos (A–Z)</option>
                      <option value="level-up">Nível (Lv.)</option>
                      <option value="machine">TM / HM</option>
                      <option value="egg">Ovo (Egg Move)</option>
                      <option value="tutor">Tutor</option>
                    </select>
                  </div>

                  {loadingMovesCatalog && (
                    <p className="font-pixel-body text-lg text-[#c27803]">
                      Carregando movimentos da PokéAPI...
                    </p>
                  )}

                  {/* Lista de Movimentos Disponíveis */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredMoves.map((moveItem) => {
                      const moveName = moveItem.name;
                      const methods = moveItem.methods || [];
                      const isChecked = (activePokemon.selectedMoves || []).includes(moveName);
                      const isDisabled =
                        !isChecked && (activePokemon.selectedMoves || []).length >= 4;
                      const moveMeta = moveMetaCache[moveName] || null;
                      const moveType = moveMeta?.type || null;
                      const typeColor = moveType ? getTypeBgColor(moveType) : null;

                      return (
                        <div
                          key={moveName}
                          style={
                            typeColor
                              ? {
                                  borderTopColor: isChecked ? '#16a34a' : typeColor,
                                  borderRightColor: isChecked ? '#16a34a' : typeColor,
                                  borderBottomColor: isChecked ? '#16a34a' : typeColor,
                                  borderLeftColor: isChecked ? '#16a34a' : typeColor,
                                  borderLeftWidth: '6px',
                                  backgroundColor: isChecked ? '#dcfce7' : `${typeColor}1a`
                                }
                              : undefined
                          }
                          className={`flex items-center justify-between gap-2 border-2 p-2.5 shadow-[inset_0_2px_0_rgba(255,255,255,0.65)] transition-all duration-150 ${
                            isChecked
                              ? 'bg-[#dcfce7] border-[#16a34a] ring-2 ring-[#16a34a]/35'
                              : 'bg-[#fcfaf0] border-[#9c9480]'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="truncate font-pixel-title text-[9px] capitalize text-[#262432]">
                              {moveName.replaceAll('-', ' ')}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {moveType && <HgssTypeBadge type={moveType} size="sm" />}
                              {moveMeta?.damageClass && (
                                <HgssCategoryBadge category={moveMeta.damageClass} />
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="bg-[#fcfaf0]/95 border border-[#787266] px-1.5 py-0.5 font-pixel-title text-[7px] text-[#262432]">
                                PWR {moveMeta ? (moveMeta.power ?? '—') : '...'}
                              </span>
                              <span className="bg-[#fcfaf0]/95 border border-[#787266] px-1.5 py-0.5 font-pixel-title text-[7px] text-[#262432]">
                                ACC{' '}
                                {moveMeta
                                  ? moveMeta.accuracy !== null
                                    ? `${moveMeta.accuracy}%`
                                    : '—'
                                  : '...'}
                              </span>
                              <span className="bg-[#fcfaf0]/95 border border-[#787266] px-1.5 py-0.5 font-pixel-title text-[7px] text-[#262432]">
                                PP {moveMeta ? (moveMeta.pp ?? '—') : '...'}
                              </span>
                              {methods.length > 0 ? (
                                methods.map((methodKey) => {
                                  let badgeText = LEARN_METHOD_LABELS[methodKey] || methodKey;
                                  if (methodKey === 'level-up' && typeof moveItem.level === 'number') {
                                    badgeText = `Lv.${moveItem.level}`;
                                  } else if (methodKey === 'machine') {
                                    badgeText = moveItem.tmHmCode || 'TM/HM';
                                  }

                                  return (
                                    <span
                                      key={methodKey}
                                      style={
                                        typeColor ? { borderColor: typeColor } : undefined
                                      }
                                      className="bg-[#fcfaf0]/90 border border-[#888274] px-1.5 py-0.5 font-pixel-title text-[7px] text-[#383430]"
                                    >
                                      {badgeText}
                                    </span>
                                  );
                                })
                              ) : (
                                <span className="bg-[#fcfaf0]/90 border border-[#888274] px-1.5 py-0.5 font-pixel-title text-[7px] text-[#585450]">
                                  HGSS
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleToggleMove(moveName)}
                            className={`shrink-0 px-2.5 py-1.5 font-pixel-title text-[8px] uppercase cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                              isChecked ? 'hgss-btn-emerald' : 'hgss-pc-btn-red'
                            }`}
                          >
                            {isChecked ? 'Remover' : 'Usar'}
                          </button>
                        </div>
                      );
                    })}

                    {!loadingMovesCatalog && filteredMoves.length === 0 && (
                      <p className="col-span-full py-6 text-center font-pixel-body text-xl text-[#686258]">
                        Nenhum movimento encontrado para o filtro atual.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default function EditTimePage() {
  return (
    <Suspense
      fallback={
        <main className="hgss-page hgss-pc-bg min-h-screen p-8 flex items-center justify-center">
          <div className="hgss-pc-panel px-6 py-4">
            <p className="font-pixel-title text-xs text-[#383430]">
              CARREGANDO...
            </p>
          </div>
        </main>
      }
    >
      <EditTimeContent />
    </Suspense>
  );
}
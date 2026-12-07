'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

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

function getBaseStatStyle(baseVal) {
  const percent = Math.min(100, Math.max(2, Math.round((baseVal / 255) * 100)));
  let colorClass = 'bg-cyan-400';

  if (baseVal < 50) colorClass = 'bg-red-500';
  else if (baseVal < 75) colorClass = 'bg-orange-400';
  else if (baseVal < 100) colorClass = 'bg-amber-400';
  else if (baseVal < 125) colorClass = 'bg-lime-400';
  else if (baseVal < 150) colorClass = 'bg-emerald-500';

  return { percent, colorClass };
}

function getCurrentStatStyle(currentVal, maxValAtLevel) {
  const ratio = maxValAtLevel > 0 ? currentVal / maxValAtLevel : 0;
  const percent = Math.min(100, Math.max(2, Math.round(ratio * 100)));
  let colorClass = 'bg-cyan-400';

  if (ratio < 0.25) colorClass = 'bg-red-500';
  else if (ratio < 0.4) colorClass = 'bg-orange-400';
  else if (ratio < 0.55) colorClass = 'bg-amber-400';
  else if (ratio < 0.72) colorClass = 'bg-lime-400';
  else if (ratio < 0.88) colorClass = 'bg-emerald-500';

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
  const [slots, setSlots] = useState(Array(6).fill(null));
  const [activeSlotIndex, setActiveSlotIndex] = useState(null);
  const [panelMode, setPanelMode] = useState(null); // 'picker' | 'editor'
  const [statViewMode, setStatViewMode] = useState('atual'); // 'atual' | 'base'

  const [abilityDescriptions, setAbilityDescriptions] = useState({});
  const [loadingAbilities, setLoadingAbilities] = useState(false);

  const [tmHmInfoCache, setTmHmInfoCache] = useState({});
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
    if (rawValue === '') {
      updateActiveSlot({ level: 1 });
      return;
    }
    const parsed = Number(rawValue);
    if (Number.isNaN(parsed)) return;
    updateActiveSlot({ level: Math.max(1, Math.min(100, Math.floor(parsed))) });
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
          name: time?.name || 'Time HGSS',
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

  if (loadingTime) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 p-8">
        <div className="mx-auto max-w-6xl animate-pulse space-y-6">
          <div className="h-10 w-64 rounded-xl bg-slate-900" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-44 rounded-2xl bg-slate-900" />
            ))}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push('/home')}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              ← Voltar
            </button>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
                Editor de Equipe • HGSS
              </p>
              <h1 className="text-2xl font-bold text-white">
                {acessoNegado ? 'Acesso Restrito' : time?.name || 'Editar Time'}
              </h1>
            </div>
          </div>

          {!acessoNegado && (
            <button
              type="button"
              disabled={savingTime}
              onClick={handleSaveTeam}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {savingTime ? 'Salvando...' : 'Salvar Time'}
            </button>
          )}
        </header>

        {acessoNegado ? (
          <section className="rounded-2xl border border-red-500/40 bg-red-950/40 p-8 text-center space-y-4">
            <h2 className="text-xl font-bold text-red-200">Você não tem acesso a este time</h2>
            <p className="mx-auto max-w-md text-sm text-red-300">
              {erro || 'Apenas o usuário que criou este time pode visualizá-lo ou editá-lo.'}
            </p>
            <button
              type="button"
              onClick={() => router.push('/home')}
              className="rounded-lg bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 cursor-pointer"
            >
              Voltar para Meus Times
            </button>
          </section>
        ) : (
          <>
            {erro && (
              <div className="rounded-xl border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200">
                {erro}
              </div>
            )}

            {feedback && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-4 py-3 text-sm text-emerald-200">
                {feedback}
              </div>
            )}

            {/* 6 Slots do Time */}
            <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {slots.map((poke, idx) => {
                const isSelected = activeSlotIndex === idx;

                if (!poke) {
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSlotClick(idx)}
                      className={`flex min-h-48 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-4 text-center transition cursor-pointer ${
                        isSelected
                          ? 'border-amber-400 bg-amber-400/10'
                          : 'border-slate-800 bg-slate-900/50 hover:border-amber-400/60 hover:bg-slate-900'
                      }`}
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-xl font-bold text-amber-400">
                        +
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Slot {idx + 1}
                      </span>
                      <span className="text-xs text-slate-500">Adicionar Pokémon</span>
                    </button>
                  );
                }

                const spriteUrl = getHgssSprite(poke.id_api, Boolean(poke.isShiny));

                return (
                  <div
                    key={idx}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSlotClick(idx)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSlotClick(idx)}
                    className={`flex min-h-48 flex-col justify-between rounded-2xl border p-3.5 transition cursor-pointer ${
                      isSelected
                        ? 'border-amber-400 bg-slate-900 ring-2 ring-amber-400/30'
                        : 'border-slate-800 bg-slate-900 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                        Lv.{poke.level || 50}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleClearSlot(idx, e)}
                        title="Remover do slot"
                        className="rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-red-950 hover:text-red-300 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="flex flex-col items-center text-center">
                      {spriteUrl && (
                        <img src={spriteUrl} alt={poke.name} className="h-16 w-16 object-contain" />
                      )}
                      <p className="mt-1 text-sm font-bold capitalize text-white">
                        {poke.name} {poke.isShiny ? '★' : ''}
                      </p>
                      <p className="text-[11px] capitalize text-slate-400">
                        {poke.ability || 'Sem habilidade'}
                      </p>
                    </div>

                    <div className="mt-2 border-t border-slate-800/80 pt-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Movimentos
                      </p>
                      <ul className="mt-1 space-y-0.5 text-[11px] capitalize text-slate-300">
                        {(poke.selectedMoves || []).slice(0, 4).map((move) => (
                          <li key={move} className="truncate">
                            • {move.replaceAll('-', ' ')}
                          </li>
                        ))}
                        {(!poke.selectedMoves || poke.selectedMoves.length === 0) && (
                          <li className="text-slate-500">Nenhum selecionado</li>
                        )}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </section>

            {syncingPokemon && (
              <div className="rounded-2xl border border-amber-400/30 bg-slate-900 p-6 text-center text-sm text-amber-300">
                Sincronizando dados do Pokémon com a PokeAPI...
              </div>
            )}

            {!syncingPokemon && panelMode === 'picker' && activeSlotIndex !== null && (
              <section className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-xl font-bold text-white">
                      Selecionar Pokémon para o Slot {activeSlotIndex + 1} (Dex HGSS)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Dados oficiais da PokéAPI • Ordenação e filtros ativos
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPanelMode(null);
                      setActiveSlotIndex(null);
                    }}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por nome ou nº Dex..."
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none lg:col-span-2"
                  />

                  <button
                    type="button"
                    onClick={() => setSortBy((prev) => (prev === 'dex' ? 'alpha' : 'dex'))}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-medium text-amber-300 hover:border-amber-400 cursor-pointer"
                  >
                    Ordem: {sortBy === 'dex' ? 'Dex (#001–#493)' : 'Alfabética (A–Z)'}
                  </button>

                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm capitalize text-white focus:border-amber-400 focus:outline-none"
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
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  >
                    <option value="all">Geração: Todas (HGSS)</option>
                    <option value="generation-i">Gen I (Kanto)</option>
                    <option value="generation-ii">Gen II (Johto)</option>
                    <option value="generation-iii">Gen III (Hoenn)</option>
                    <option value="generation-iv">Gen IV (Sinnoh)</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pickerShinyPreview}
                      onChange={(e) => setPickerShinyPreview(e.target.checked)}
                    />
                    Pré-visualizar sprites Shiny
                  </label>
                  <span className="text-xs text-slate-400">
                    {loadingCatalog ? 'Carregando Dex...' : `${filteredCatalog.length} Pokémon`}
                  </span>
                </div>

                <div className="grid max-h-[480px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {filteredCatalog.map((poke) => (
                    <div
                      key={poke.id}
                      className="flex flex-col items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-center"
                    >
                      <span className="text-[11px] font-mono text-slate-500">
                        #{String(poke.id).padStart(3, '0')}
                      </span>
                      <img
                        src={getHgssSprite(poke.id, pickerShinyPreview)}
                        alt={poke.name}
                        loading="lazy"
                        className="h-14 w-14 object-contain"
                      />
                      <div>
                        <p className="text-xs font-bold capitalize text-white">{poke.name}</p>
                        <div className="mt-1 flex flex-wrap justify-center gap-1">
                          {(poke.types || []).map((t) => (
                            <span
                              key={t}
                              className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] capitalize text-slate-300"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectFromPicker(poke)}
                        className="mt-1 w-full rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 cursor-pointer"
                      >
                        Selecionar
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!syncingPokemon && panelMode === 'editor' && activePokemon && (
              <section className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-4">
                    <img
                      src={getHgssSprite(activePokemon.id_api, Boolean(activePokemon.isShiny))}
                      alt={activePokemon.name}
                      className="h-20 w-20 rounded-xl border border-slate-800 bg-slate-950 p-1 object-contain"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-2xl font-bold capitalize text-white">
                          {activePokemon.name}
                        </h2>
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                          #{String(activePokemon.id_api).padStart(3, '0')}
                        </span>
                        <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-medium text-amber-300">
                          {formatGenerationLabel(activeGeneration)}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {(activePokemon.types || []).map((type) => (
                          <span
                            key={type}
                            className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs capitalize text-slate-200"
                          >
                            {type}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {evolutions.map((evoName) => (
                      <button
                        key={evoName}
                        type="button"
                        onClick={() => handleEvolve(evoName)}
                        className="rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold capitalize text-slate-950 hover:bg-amber-300 cursor-pointer"
                      >
                        Evoluir para {evoName}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPanelMode('picker')}
                      className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      Trocar Pokémon
                    </button>
                  </div>
                </div>

                {/* Shiny e Nível */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Shiny
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveSlot((curr) => ({ ...curr, isShiny: !curr.isShiny }))
                      }
                      className={`mt-2 w-full rounded-lg px-3 py-2 text-sm font-semibold transition cursor-pointer ${
                        activePokemon.isShiny
                          ? 'bg-amber-400 text-slate-950'
                          : 'border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {activePokemon.isShiny ? '★ Shiny Ativado' : 'Normal (Clique p/ Shiny)'}
                    </button>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="poke-level-input"
                        className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                      >
                        Nível (1–100)
                      </label>
                      <input
                        id="poke-level-input"
                        type="number"
                        min={1}
                        max={100}
                        value={activePokemon.level || 50}
                        onChange={(e) => handleLevelInput(e.target.value)}
                        className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-right font-mono text-sm font-bold text-amber-400 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <input
                      aria-label="Controle deslizante de nível"
                      type="range"
                      min={1}
                      max={100}
                      value={activePokemon.level || 50}
                      onChange={(e) => handleLevelInput(e.target.value)}
                      className="mt-3 w-full accent-amber-400 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Habilidades HGSS e Descrições */}
                <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Habilidades HGSS e Descrições
                    </h3>
                    {loadingAbilities && (
                      <span className="text-xs text-amber-300">
                        Carregando descrições na PokéAPI...
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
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
                          className={`rounded-xl border p-3 transition ${
                            hasSingleAbility
                              ? 'border-amber-400/70 bg-slate-900 cursor-default'
                              : isSelectedAbility
                              ? 'border-amber-400/70 bg-slate-900 cursor-pointer'
                              : 'border-slate-800 bg-slate-900/50 hover:border-slate-700 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold capitalize text-white">
                              {abName.replaceAll('-', ' ')}
                            </span>
                            {hasSingleAbility ? (
                              <span className="rounded bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                Única (Fixa)
                              </span>
                            ) : (
                              isSelectedAbility && (
                                <span className="rounded bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                  Ativa
                                </span>
                              )
                            )}
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{descText}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Status com Botão de Alternar (Base vs. Atual) */}
                <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/70 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                        {statViewMode === 'base'
                          ? 'Status Base (PokéAPI)'
                          : `Status Atual (Lv. ${activePokemon.level || 50})`}
                      </h3>
                      <p className="text-xs text-slate-400">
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
                        className="rounded-lg border border-amber-400/50 bg-amber-400/10 px-3.5 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-400/20 cursor-pointer"
                      >
                        {statViewMode === 'base'
                          ? `Ver Status Atual (Lv. ${activePokemon.level || 50})`
                          : 'Ver Status Base'}
                      </button>

                      {statViewMode === 'atual' && (
                        <>
                          <button
                            type="button"
                            onClick={handleClearAllEvs}
                            disabled={totalEvs === 0}
                            className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-900/60 disabled:opacity-40 cursor-pointer"
                          >
                            Limpar Todos os EVs
                          </button>
                          <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-slate-300 border border-slate-800">
                            EVs: <strong className="text-amber-400">{totalEvs}</strong> / 510
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {statViewMode === 'atual' && (
                    <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="poke-nature"
                          className="text-xs font-bold uppercase tracking-wider text-slate-300"
                        >
                          Natureza
                        </label>
                        <select
                          id="poke-nature"
                          value={activeNatureName}
                          onChange={(e) => updateActiveSlot({ nature: e.target.value })}
                          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm capitalize text-white focus:border-amber-400 focus:outline-none"
                        >
                          {NATURES.map(([natName]) => (
                            <option key={natName} value={natName}>
                              {natName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        {activeNatureInfo.plus ? (
                          <span>
                            Favorecido (+10%):{' '}
                            <strong className="text-sky-400">
                              {STAT_LABELS[activeNatureInfo.plus]}
                            </strong>
                          </span>
                        ) : (
                          <span className="text-slate-400">Natureza neutra (sem alteração)</span>
                        )}
                        {activeNatureInfo.minus && (
                          <span>
                            Prejudicado (-10%):{' '}
                            <strong className="text-red-400">
                              {STAT_LABELS[activeNatureInfo.minus]}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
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
                      const maxStatAtLevel = calcStat(
                        key,
                        255,
                        31,
                        252,
                        currentLevel,
                        activeNatureName
                      );

                      const { percent: barPercent, colorClass } = isBaseMode
                        ? getBaseStatStyle(baseVal)
                        : getCurrentStatStyle(computed, maxStatAtLevel);

                      const isBoosted = !isBaseMode && activeNatureInfo.plus === key;
                      const isLowered = !isBaseMode && activeNatureInfo.minus === key;

                      const statNameColorClass = isBoosted
                        ? 'text-sky-400'
                        : isLowered
                        ? 'text-red-400'
                        : 'text-slate-200';

                      return (
                        <div
                          key={key}
                          className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 lg:grid-cols-12 lg:items-center"
                        >
                          <div className="flex items-center gap-1.5 lg:col-span-2">
                            <span
                              className={`text-xs font-bold uppercase tracking-wider ${statNameColorClass}`}
                            >
                              {STAT_LABELS[key] || key}
                            </span>
                            {isBoosted && (
                              <span className="text-[11px] font-bold text-sky-400">▲</span>
                            )}
                            {isLowered && (
                              <span className="text-[11px] font-bold text-red-400">▼</span>
                            )}
                          </div>

                          <div
                            className={`flex items-center gap-3 ${
                              isBaseMode ? 'lg:col-span-10' : 'lg:col-span-6'
                            }`}
                          >
                            <span className="w-12 text-right font-mono text-sm font-bold text-white">
                              {displayedValue}
                            </span>
                            <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-950 border border-slate-800">
                              <div
                                style={{ width: `${barPercent}%` }}
                                className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
                              />
                            </div>
                            <span className="w-14 text-right font-mono text-[11px] text-slate-400">
                              {isBaseMode ? 'BASE' : `LV.${currentLevel}`}
                            </span>
                          </div>

                          {!isBaseMode && (
                            <div className="grid grid-cols-2 gap-2 text-xs lg:col-span-4">
                              <label className="space-y-1 text-slate-400">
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
                                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-white focus:border-amber-400 focus:outline-none"
                                />
                              </label>

                              <div className="space-y-1 text-slate-400">
                                <div className="flex items-center justify-between gap-1">
                                  <span>EV (0–252)</span>
                                  <button
                                    type="button"
                                    onClick={() => handleClearSingleEv(key)}
                                    disabled={evVal === 0}
                                    title={`Limpar EV de ${STAT_LABELS[key] || key}`}
                                    className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-red-300 hover:bg-red-950/60 disabled:opacity-30 cursor-pointer"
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
                                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-white focus:border-amber-400 focus:outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Seleção de Movimentos */}
                <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/70 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                        Movimentos HGSS ({(activePokemon.selectedMoves || []).length}/4 selecionados)
                      </h3>
                      <p className="text-xs text-slate-400">
                        {moveMethodFilter === 'level-up'
                          ? 'Ordenado por nível de aprendizado'
                          : moveMethodFilter === 'machine'
                          ? 'Ordenado pelo número do TM / HM'
                          : 'Ordenado em ordem alfabética (A–Z)'}
                      </p>
                    </div>
                    {loadingMovesCatalog && (
                      <span className="text-xs text-amber-300">
                        Carregando movimentos da PokéAPI...
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, mIdx) => {
                      const chosenMove = (activePokemon.selectedMoves || [])[mIdx];
                      return (
                        <div
                          key={mIdx}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs"
                        >
                          {chosenMove ? (
                            <>
                              <span className="truncate font-semibold capitalize text-emerald-300">
                                {chosenMove.replaceAll('-', ' ')}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleToggleMove(chosenMove)}
                                title="Remover movimento"
                                className="text-slate-400 hover:text-red-300 cursor-pointer"
                              >
                                ✕
                              </button>
                            </>
                          ) : (
                            <span className="text-slate-500">Ataque {mIdx + 1} vazio</span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={moveSearch}
                      onChange={(e) => setMoveSearch(e.target.value)}
                      placeholder="Buscar movimento ou TM/HM..."
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none sm:col-span-2"
                    />

                    <select
                      value={moveMethodFilter}
                      onChange={(e) => setMoveMethodFilter(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="all">Todos (Ordem Alfabética)</option>
                      <option value="level-up">Nível (Ordem de Nível)</option>
                      <option value="machine">TM/HM (Ordem TM/HM)</option>
                      <option value="egg">Ovo (Egg Move)</option>
                      <option value="tutor">Tutor de Movimentos</option>
                    </select>
                  </div>

                  <div className="grid max-h-80 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredMoves.map((moveItem) => {
                      const moveName = moveItem.name;
                      const methods = moveItem.methods || [];
                      const isChecked = (activePokemon.selectedMoves || []).includes(moveName);
                      const isDisabled =
                        !isChecked && (activePokemon.selectedMoves || []).length >= 4;

                      return (
                        <div
                          key={moveName}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition ${
                            isChecked
                              ? 'border-emerald-500/60 bg-emerald-950/30'
                              : 'border-slate-800 bg-slate-900/80'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="truncate text-xs font-bold capitalize text-white">
                              {moveName.replaceAll('-', ' ')}
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {methods.length > 0 ? (
                                methods.map((methodKey) => {
                                  let badgeText = LEARN_METHOD_LABELS[methodKey] || methodKey;
                                  if (methodKey === 'level-up' && typeof moveItem.level === 'number') {
                                    badgeText = `Nível ${moveItem.level}`;
                                  } else if (methodKey === 'machine') {
                                    badgeText = moveItem.tmHmCode || 'TM/HM';
                                  }

                                  return (
                                    <span
                                      key={methodKey}
                                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"
                                    >
                                      {badgeText}
                                    </span>
                                  );
                                })
                              ) : (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                  HGSS
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleToggleMove(moveName)}
                            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                              isChecked
                                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                : 'bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:opacity-35 disabled:cursor-not-allowed'
                            }`}
                          >
                            {isChecked ? 'Remover' : 'Selecionar'}
                          </button>
                        </div>
                      );
                    })}

                    {!loadingMovesCatalog && filteredMoves.length === 0 && (
                      <p className="col-span-full py-6 text-center text-xs text-slate-400">
                        Nenhum movimento encontrado para o filtro atual.
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function EditTimePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-950 text-slate-100 p-8">
          <p className="text-sm text-slate-400">Carregando editor de time...</p>
        </main>
      }
    >
      <EditTimeContent />
    </Suspense>
  );
}
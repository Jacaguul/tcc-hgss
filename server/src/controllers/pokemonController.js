import { db } from '../db/firebase.js';
import { doc, setDoc } from 'firebase/firestore';
import axios from 'axios';

const GEN_ORDER = {
  'generation-i': 1,
  'generation-ii': 2,
  'generation-iii': 3,
  'generation-iv': 4,
  'generation-v': 5,
  'generation-vi': 6,
  'generation-vii': 7,
  'generation-viii': 8,
  'generation-ix': 9
};

function getGenerationByDex(dexId) {
  const numId = Number(dexId) || 1;
  if (numId <= 151) return 'generation-i';
  if (numId <= 251) return 'generation-ii';
  if (numId <= 386) return 'generation-iii';
  return 'generation-iv';
}

function extractHgssAbilities(data) {
  let abilitiesSource = Array.isArray(data?.abilities) ? data.abilities : [];

  if (Array.isArray(data?.past_abilities) && data.past_abilities.length > 0) {
    const relevantPast = data.past_abilities
      .filter((entry) => (GEN_ORDER[entry?.generation?.name] || 99) >= 4)
      .sort(
        (a, b) =>
          (GEN_ORDER[a?.generation?.name] || 99) - (GEN_ORDER[b?.generation?.name] || 99)
      )[0];

    if (relevantPast?.abilities?.length > 0) {
      const slotMap = new Map(abilitiesSource.map((a) => [a.slot, a]));
      for (const pastItem of relevantPast.abilities) {
        if (pastItem.ability === null) {
          slotMap.delete(pastItem.slot);
        } else {
          slotMap.set(pastItem.slot, pastItem);
        }
      }
      abilitiesSource = Array.from(slotMap.values());
    }
  }

  return abilitiesSource
    .filter((a) => a && a.is_hidden === false && a.ability?.name)
    .sort((a, b) => (a.slot || 0) - (b.slot || 0))
    .map((a) => a.ability.name);
}

function extractHgssMoveNames(rawMoves = []) {
  return rawMoves
    .filter((m) =>
      (m.version_group_details || []).some(
        (d) => d.version_group?.name === 'heartgold-soulsilver'
      )
    )
    .map((m) => m.move?.name)
    .filter(Boolean);
}

export async function sincronizarPokemon(req, res) {
  try {
    const { nomeOuId } = req.params;

    const { data } = await axios.get(`https://pokeapi.co/api/v2/pokemon/${nomeOuId}`);

    const pokemonData = {
      id_api: data.id,
      name: data.name,
      types: data.types.map((t) => t.type.name),
      abilities: extractHgssAbilities(data),
      stats: data.stats.map((s) => ({
        name: s.stat.name,
        base: s.base_stat
      })),
      sprites: {
        front_default: data.sprites.front_default,
        gen4_front:
          data.sprites.versions?.['generation-iv']?.['heartgold-soulsilver']?.front_default ||
          data.sprites.front_default
      },
      moves: extractHgssMoveNames(data.moves),
      generation: getGenerationByDex(data.id)
    };

    await setDoc(doc(db, 'pokemons', data.name), pokemonData);

    res.status(200).json({ mensagem: 'Pokémon salvo no Firestore', data: pokemonData });
  } catch (error) {
    console.error(error);
    res.status(500).json({ erro: error.message });
  }
}
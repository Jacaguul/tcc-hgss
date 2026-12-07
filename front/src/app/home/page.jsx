'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api';

function getPokemonSprite(pokemon) {
  if (!pokemon) return null;

  if (typeof pokemon === 'string' || typeof pokemon === 'number') {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-iv/heartgold-soulsilver/${pokemon}.png`;
  }

  const pokeId = pokemon.id_api || pokemon.id;
  const isShiny = Boolean(pokemon.isShiny);

  if (pokeId) {
    return isShiny
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-iv/heartgold-soulsilver/shiny/${pokeId}.png`
      : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-iv/heartgold-soulsilver/${pokeId}.png`;
  }

  if (pokemon.sprite) return pokemon.sprite;
  return null;
}

function getPokemonName(pokemon, index) {
  if (typeof pokemon === 'object' && pokemon?.name) {
    return pokemon.isShiny ? `${pokemon.name} ★` : pokemon.name;
  }
  return `Pokémon ${index + 1}`;
}

export default function Home() {
  const router = useRouter();

  const [userId, setUserId] = useState('');
  const [times, setTimes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  // Modal de criação de time
  const [modalCriarAberto, setModalCriarAberto] = useState(false);
  const [novoNomeTime, setNovoNomeTime] = useState('');
  const [criando, setCriando] = useState(false);

  // Modal de confirmação de exclusão
  const [timeParaExcluir, setTimeParaExcluir] = useState(null);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    const storedUser =
      typeof window !== 'undefined'
        ? JSON.parse(localStorage.getItem('usuario') || 'null')
        : null;

    const activeUserId = storedUser?.id || storedUser?.uid || storedUser?.user_id || '';

    if (!activeUserId) {
      router.push('/');
      return;
    }

    setUserId(activeUserId);
  }, [router]);

  useEffect(() => {
    if (!userId) return;

    async function carregarTimes() {
      setLoading(true);
      setErro('');
      try {
        const res = await fetch(`${API_URL}/times/usuario/${encodeURIComponent(userId)}`);
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.erro || 'Não foi possível carregar os times.');
        }

        setTimes(Array.isArray(data) ? data : []);
      } catch (err) {
        setErro(err.message);
      } finally {
        setLoading(false);
      }
    }

    carregarTimes();
  }, [userId]);

  function redirecionarParaEdicao(timeId) {
    if (!timeId) {
      setErro('ID do time inválido para redirecionamento.');
      return;
    }
    router.push(`/edit-time?id=${encodeURIComponent(timeId)}`);
  }

  async function handleConfirmarCriacao(e) {
    e.preventDefault();
    if (!novoNomeTime.trim() || criando) return;

    setCriando(true);
    setErro('');
    try {
      const res = await fetch(`${API_URL}/times`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': userId
        },
        body: JSON.stringify({
          user_id: userId,
          name: novoNomeTime.trim(),
          pokemons: []
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.erro || 'Erro ao criar time.');
      }

      if (!data?.id) {
        throw new Error('O backend não retornou o ID do novo time.');
      }

      setModalCriarAberto(false);
      setNovoNomeTime('');
      redirecionarParaEdicao(data.id);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCriando(false);
    }
  }

  function handleEditarTime(timeId) {
    redirecionarParaEdicao(timeId);
  }

  async function handleConfirmarExclusao() {
    if (!timeParaExcluir || excluindo) return;

    setExcluindo(true);
    setErro('');
    try {
      const res = await fetch(`${API_URL}/times/${encodeURIComponent(timeParaExcluir.id)}`, {
        method: 'DELETE',
        headers: {
          'x-user-id': userId
        }
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : {};
      if (!res.ok) {
        throw new Error(
          data.erro ||
            `Erro ao excluir o time (HTTP ${res.status}). Verifique se o servidor da API está atualizado e rodando em ${API_URL}.`
        );
      }

      setTimes((prev) => prev.filter((t) => t.id !== timeParaExcluir.id));
      setTimeParaExcluir(null);
    } catch (err) {
      setErro(err.message);
    } finally {
      setExcluindo(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-6 py-10">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Cabeçalho */}
        <header className="flex flex-col gap-2 border-b border-slate-800 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              HeartGold &amp; SoulSilver • Team Builder
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-white">
              Meus Times
            </h1>
          </div>
          <p className="text-sm text-slate-400">
            Máximo de 6 Pokémon por equipe
          </p>
        </header>

        {/* Mensagem de erro */}
        {erro && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200">
            {erro}
          </div>
        )}

        {/* Área principal: Botão/Espaço Criar Time + Lista de Times */}
        {loading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {[1, 2, 3, 4].map((skeleton) => (
              <div
                key={skeleton}
                className="h-40 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60"
              />
            ))}
          </div>
        ) : (
          <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Espaço / Botão para criar um novo time */}
            <button
              type="button"
              onClick={() => {
                setNovoNomeTime('');
                setModalCriarAberto(true);
              }}
              className="group flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-amber-400/50 bg-slate-900/50 p-6 text-center transition hover:border-amber-400 hover:bg-amber-400/10 cursor-pointer"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/15 text-2xl font-bold text-amber-400 transition group-hover:scale-105">
                +
              </span>
              <span className="text-base font-semibold text-white">
                Criar Novo Time
              </span>
              <span className="text-xs text-slate-400">
                Escolha um nome e monte sua equipe de Johto/Kanto
              </span>
            </button>

            {/* Cards dos times existentes */}
            {times.map((time) => {
              const pokemons = Array.isArray(time.pokemons) ? time.pokemons.slice(0, 6) : [];

              return (
                <article
                  key={time.id}
                  className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-sm transition hover:border-slate-700"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-lg font-bold text-white break-words">
                        {time.name}
                      </h2>
                      <span className="shrink-0 rounded-full bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
                        {pokemons.length}/6
                      </span>
                    </div>

                    {/* Mini ícones dos Pokémon */}
                    <div className="grid grid-cols-6 gap-2 rounded-xl bg-slate-950/70 p-3 border border-slate-800/80">
                      {Array.from({ length: 6 }).map((_, idx) => {
                        const poke = pokemons[idx];
                        const spriteUrl = getPokemonSprite(poke);

                        return (
                          <div
                            key={idx}
                            title={poke ? getPokemonName(poke, idx) : 'Slot vazio'}
                            className="flex h-12 items-center justify-center rounded-lg bg-slate-900/90 border border-slate-800"
                          >
                            {spriteUrl ? (
                              <img
                                src={spriteUrl}
                                alt={getPokemonName(poke, idx)}
                                className="h-9 w-9 object-contain pixelated"
                              />
                            ) : (
                              <span className="text-xs text-slate-600">—</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ações: Editar e Excluir */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleEditarTime(time.id)}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 cursor-pointer"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimeParaExcluir(time)}
                      className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-900/60 hover:text-white cursor-pointer"
                    >
                      Excluir
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {!loading && times.length === 0 && (
          <p className="text-center text-sm text-slate-400">
            Você ainda não possui times salvos. Clique em <strong>Criar Novo Time</strong> para começar.
          </p>
        )}
      </div>

      {/* Modal: Escolher nome e confirmar criação */}
      {modalCriarAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
            <h2 className="text-xl font-bold text-white">Novo Time HGSS</h2>
            <p className="mt-1 text-sm text-slate-400">
              Digite o nome do time para criá-lo e ir direto para a edição.
            </p>

            <form onSubmit={handleConfirmarCriacao} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="nome-time"
                  className="block text-sm font-medium text-slate-200"
                >
                  Nome do time
                </label>
                <input
                  id="nome-time"
                  type="text"
                  required
                  maxLength={40}
                  value={novoNomeTime}
                  onChange={(e) => setNovoNomeTime(e.target.value)}
                  placeholder="Ex.: Equipe Liga Johto"
                  autoFocus
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={criando}
                  onClick={() => setModalCriarAberto(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={criando || !novoNomeTime.trim()}
                  className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                >
                  {criando ? 'Criando...' : 'Confirmar e Editar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmação antes de excluir */}
      {timeParaExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
            <h2 className="text-xl font-bold text-white">Excluir time</h2>
            <p className="mt-2 text-sm text-slate-300">
              Tem certeza de que deseja excluir o time{' '}
              <strong className="text-white">&ldquo;{timeParaExcluir.name}&rdquo;</strong>? Essa
              ação removerá o time permanentemente do banco de dados.
            </p>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={excluindo}
                onClick={() => setTimeParaExcluir(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindo}
                onClick={handleConfirmarExclusao}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-50 cursor-pointer"
              >
                {excluindo ? 'Excluindo...' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
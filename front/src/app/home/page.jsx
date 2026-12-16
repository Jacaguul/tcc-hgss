'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import HgssCityBackground from '@/components/backgrounds/HgssCityBackground';
import HgssGoldParade from '@/components/animations/HgssGoldParade';
import '@/styles/hgss.css';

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

function PixelSunIcon() {
  return (
    <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="5" y="0" width="2" height="2" fill="#fef08a" />
      <rect x="5" y="10" width="2" height="2" fill="#fef08a" />
      <rect x="0" y="5" width="2" height="2" fill="#fef08a" />
      <rect x="10" y="5" width="2" height="2" fill="#fef08a" />
      <rect x="2" y="2" width="1" height="1" fill="#fde047" />
      <rect x="9" y="2" width="1" height="1" fill="#fde047" />
      <rect x="2" y="9" width="1" height="1" fill="#fde047" />
      <rect x="9" y="9" width="1" height="1" fill="#fde047" />
      <rect x="4" y="3" width="4" height="6" fill="#facc15" />
      <rect x="3" y="4" width="6" height="4" fill="#facc15" />
      <rect x="4" y="4" width="3" height="3" fill="#fef9c3" />
    </svg>
  );
}

function PixelMoonIcon() {
  return (
    <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="1" width="4" height="1" fill="#e2e8f0" />
      <rect x="2" y="2" width="4" height="2" fill="#f8fafc" />
      <rect x="1" y="4" width="3" height="4" fill="#f8fafc" />
      <rect x="2" y="8" width="4" height="2" fill="#e2e8f0" />
      <rect x="4" y="10" width="5" height="1" fill="#cbd5e1" />
      <rect x="7" y="9" width="3" height="1" fill="#cbd5e1" />
      <rect x="9" y="2" width="1" height="1" fill="#fde047" />
      <rect x="8" y="5" width="1" height="1" fill="#bae6fd" />
    </svg>
  );
}

function PixelPokeballSmall({ className = '' }) {
  return (
    <svg
      viewBox="0 0 12 12"
      width="18"
      height="18"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="1" width="4" height="1" fill="#181622" />
      <rect x="2" y="2" width="2" height="1" fill="#181622" />
      <rect x="8" y="2" width="2" height="1" fill="#181622" />
      <rect x="1" y="3" width="1" height="6" fill="#181622" />
      <rect x="10" y="3" width="1" height="6" fill="#181622" />
      <rect x="2" y="9" width="2" height="1" fill="#181622" />
      <rect x="8" y="9" width="2" height="1" fill="#181622" />
      <rect x="4" y="10" width="4" height="1" fill="#181622" />
      <rect x="4" y="2" width="4" height="1" fill="#ef4444" />
      <rect x="2" y="3" width="8" height="2" fill="#ef4444" />
      <rect x="2" y="5" width="8" height="2" fill="#181622" />
      <rect x="2" y="7" width="8" height="2" fill="#ffffff" />
      <rect x="4" y="9" width="4" height="1" fill="#e2e8f0" />
      <rect x="5" y="5" width="2" height="2" fill="#ffffff" />
    </svg>
  );
}

export default function Home() {
  const router = useRouter();

  const [userId, setUserId] = useState('');
  const [times, setTimes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  // Alternância Dia / Noite do fundo da cidade
  const [timeOfDay, setTimeOfDay] = useState('day');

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
          'x-user-id': userId,
        },
        body: JSON.stringify({
          user_id: userId,
          name: novoNomeTime.trim(),
          pokemons: [],
        }),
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
          'x-user-id': userId,
        },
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

  const isNight = timeOfDay === 'night';

  return (
    <main className="hgss-page relative min-h-screen w-full flex flex-col justify-between overflow-x-hidden">
      {/* 16-bit Johto City Animated Background (Day / Night) */}
      <HgssCityBackground timeOfDay={timeOfDay} />

      {/* Conteúdo Principal: Cabeçalho + Seleção de Times */}
      <div className="relative z-10 mx-auto w-full max-w-5xl px-4 sm:px-6 pt-4 pb-1 space-y-4">
        {/* Cabeçalho HGSS + Botão Dia/Noite */}
        <header className="hgss-window overflow-hidden">
          <div className="hgss-window-header px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <PixelPokeballSmall className="hgss-pokeball-wobble" />
              <span className="font-pixel-title text-xs sm:text-sm tracking-wider flex items-center gap-2">
                <span className="text-[#fffdf5] drop-shadow-[2px_2px_0_#181622]">
                  Team Builder
                </span>
                <span className="inline-flex">
                  <span className="text-[#ffd53d] drop-shadow-[2px_2px_0_#5c1908]">HG</span>
                  <span className="text-[#e2e8f0] drop-shadow-[2px_2px_0_#14233c]">SS</span>
                </span>
              </span>
            </div>

            {/* Botão de alternância Dia / Noite */}
            <button
              type="button"
              onClick={() => setTimeOfDay((prev) => (prev === 'day' ? 'night' : 'day'))}
              className={`hgss-daynight-btn px-3 py-1.5 font-pixel-title text-[10px] flex items-center gap-2 cursor-pointer ${
                isNight
                  ? 'bg-[#1e3a8a] text-[#e0f2fe]'
                  : 'bg-[#f59e0b] text-[#fffbeb]'
              }`}
              title="Alternar cenário entre Dia e Noite"
            >
              {isNight ? <PixelMoonIcon /> : <PixelSunIcon />}
              <span>{isNight ? 'NOITE' : 'DIA'}</span>
            </button>
          </div>

          <div className="px-4 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h1 className="font-pixel-title text-base sm:text-xl text-[#262432] tracking-wide">
                MEUS TIMES
              </h1>
              <p className="font-pixel-body text-lg sm:text-xl text-[#524e63]">
                Gerencie suas equipes de Johto &amp; Kanto
              </p>
            </div>

            <div className="inline-flex items-center gap-2 self-start sm:self-center bg-[#ebe7d5] border-2 border-[#3c3a4d] px-2.5 py-1 shadow-[inset_2px_2px_0_#ffffff]">
              <span className="inline-block w-2 h-2 bg-[#16a34a] border border-[#181622]" />
              <span className="font-pixel-title text-[8px] sm:text-[9px] text-[#262432]">
                MÁX. 6 POKÉMON / TIME
              </span>
            </div>
          </div>
        </header>

        {/* Mensagem de erro */}
        {erro && (
          <div role="alert" className="hgss-error-box px-4 py-3 flex items-start gap-3">
            <span className="font-pixel-title text-xs bg-[#dc2626] text-white px-1.5 py-0.5 border-2 border-[#7f1d1d] shrink-0">
              !
            </span>
            <p className="font-pixel-body text-xl leading-tight">{erro}</p>
          </div>
        )}

        {/* Área principal: Botão Criar Time + Lista de Times */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((skeleton) => (
              <div
                key={skeleton}
                className="hgss-team-card h-38 animate-pulse opacity-80"
              />
            ))}
          </div>
        ) : (
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Botão / Card para criar um novo time */}
            <button
              type="button"
              onClick={() => {
                setNovoNomeTime('');
                setModalCriarAberto(true);
              }}
              className="hgss-create-card group flex min-h-[152px] flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer"
            >
              <span className="flex h-11 w-11 items-center justify-center bg-[#f59e0b] border-3 border-[#181622] shadow-[inset_0_3px_0_#fde047,0_4px_0_#181622] font-pixel-title text-xl text-white transition-transform duration-200 group-hover:scale-110">
                +
              </span>
              <span className="font-pixel-title text-xs text-[#262432] tracking-wider flex items-center gap-2">
                <span className="hgss-cursor text-[#d97706] opacity-0 group-hover:opacity-100">
                  ▶
                </span>
                CRIAR NOVO TIME
              </span>
              <span className="font-pixel-body text-lg text-[#575366] leading-tight">
                Escolha um nome e monte sua equipe de Johto/Kanto
              </span>
            </button>

            {/* Cards dos times existentes */}
            {times.map((time) => {
              const pokemons = Array.isArray(time.pokemons) ? time.pokemons.slice(0, 6) : [];

              return (
                <article
                  key={time.id}
                  className="hgss-team-card flex flex-col justify-between overflow-hidden"
                >
                  {/* Barra Superior do Card */}
                  <div className="bg-[#ebe7d5] border-b-3 border-[#262432] px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PixelPokeballSmall className="shrink-0" />
                      <h2 className="font-pixel-title text-[11px] sm:text-xs text-[#262432] truncate">
                        {time.name}
                      </h2>
                    </div>
                    <span className="shrink-0 bg-[#262432] text-[#ffd53d] px-2 py-0.5 font-pixel-title text-[8px] border-2 border-[#181622]">
                      {pokemons.length}/6
                    </span>
                  </div>

                  {/* Slots da Party (6 Pokémon) */}
                  <div className="p-2.5 sm:p-3 space-y-2.5">
                    <div className="grid grid-cols-6 gap-1 sm:gap-1.5 bg-[#2b362e]/10 p-1.5 sm:p-2 border-2 border-[#c9c3ad]">
                      {Array.from({ length: 6 }).map((_, idx) => {
                        const poke = pokemons[idx];
                        const spriteUrl = getPokemonSprite(poke);

                        return (
                          <div
                            key={idx}
                            title={poke ? getPokemonName(poke, idx) : 'Slot vazio'}
                            className="hgss-party-slot flex h-10 sm:h-11 items-center justify-center"
                          >
                            {spriteUrl ? (
                              <img
                                src={spriteUrl}
                                alt={getPokemonName(poke, idx)}
                                className="h-8 w-8 sm:h-9 sm:w-9 object-contain"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            ) : (
                              <span className="font-pixel-title text-[9px] text-[#7c8c78]">
                                —
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Ações: Editar e Excluir */}
                    <div className="flex items-center justify-end gap-2 sm:gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleEditarTime(time.id)}
                        className="hgss-btn-emerald flex-1 sm:flex-none px-3.5 py-2 sm:py-1.5 font-pixel-title text-[9px] tracking-wider uppercase cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimeParaExcluir(time)}
                        className="hgss-btn-danger flex-1 sm:flex-none px-3.5 py-2 sm:py-1.5 font-pixel-title text-[9px] tracking-wider uppercase cursor-pointer"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {!loading && times.length === 0 && (
          <div className="hgss-window max-w-xl mx-auto px-5 py-4 text-center">
            <p className="font-pixel-body text-2xl text-[#3c3a4d]">
              Você ainda não possui times salvos. Clique em{' '}
              <strong className="text-[#b45309]">CRIAR NOVO TIME</strong> para começar sua jornada!
            </p>
          </div>
        )}
      </div>

      {/* Animação abaixo da seleção de times: Protagonista Gold caminhando com seus Pokémon */}
      <HgssGoldParade timeOfDay={timeOfDay} />

      {/* Modal: Escolher nome e confirmar criação */}
      {modalCriarAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="hgss-window w-full max-w-md overflow-hidden">
            <div className="hgss-window-header px-4 py-3 flex items-center gap-2.5">
              <PixelPokeballSmall className="hgss-pokeball-wobble" />
              <h2 className="font-pixel-title text-xs sm:text-sm text-[#fffef5] drop-shadow-[2px_2px_0_#181622]">
                NOVO TIME HGSS
              </h2>
            </div>

            <div className="p-5 sm:p-6">
              <p className="font-pixel-body text-xl text-[#3c3a4d] leading-snug">
                Digite o nome do time para criá-lo e ir direto para a edição.
              </p>

              <form onSubmit={handleConfirmarCriacao} className="mt-5 space-y-5">
                <div>
                  <label
                    htmlFor="nome-time"
                    className="font-pixel-title text-[10px] text-[#262432] mb-2 flex items-center gap-2 uppercase"
                  >
                    <span className="hgss-cursor text-[#d97706]">▶</span>
                    Nome do time
                  </label>
                  <div className="hgss-input-wrap px-3 py-2">
                    <input
                      id="nome-time"
                      type="text"
                      required
                      maxLength={40}
                      value={novoNomeTime}
                      onChange={(e) => setNovoNomeTime(e.target.value)}
                      placeholder="Ex.: Equipe Liga Johto"
                      autoFocus
                      className="hgss-input select-text"
                    />
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3 pt-2">
                  <button
                    type="button"
                    disabled={criando}
                    onClick={() => setModalCriarAberto(false)}
                    className="hgss-btn-secondary w-full sm:w-auto px-4 py-2.5 font-pixel-title text-[10px] uppercase cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={criando || !novoNomeTime.trim()}
                    className="hgss-btn-primary w-full sm:w-auto px-4 py-2.5 font-pixel-title text-[10px] uppercase cursor-pointer disabled:opacity-50"
                  >
                    {criando ? 'Criando...' : 'Confirmar'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmação antes de excluir */}
      {timeParaExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="hgss-window w-full max-w-md overflow-hidden">
            <div className="bg-[#b91c1c] border-b-3 border-[#262432] px-4 py-3 flex items-center gap-2.5 shadow-[inset_0_3px_0_rgba(255,255,255,0.25)]">
              <span className="font-pixel-title text-xs bg-white text-[#b91c1c] px-1.5 py-0.5 border-2 border-[#181622]">
                !
              </span>
              <h2 className="font-pixel-title text-xs sm:text-sm text-white drop-shadow-[2px_2px_0_#181622]">
                EXCLUIR TIME
              </h2>
            </div>

            <div className="p-5 sm:p-6">
              <p className="font-pixel-body text-2xl text-[#262432] leading-snug">
                Tem certeza de que deseja excluir o time{' '}
                <strong className="text-[#b91c1c]">
                  &ldquo;{timeParaExcluir.name}&rdquo;
                </strong>
                ? Essa ação removerá o time permanentemente.
              </p>

              <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3">
                <button
                  type="button"
                  disabled={excluindo}
                  onClick={() => setTimeParaExcluir(null)}
                  className="hgss-btn-secondary w-full sm:w-auto px-4 py-2.5 font-pixel-title text-[10px] uppercase cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={excluindo}
                  onClick={handleConfirmarExclusao}
                  className="hgss-btn-danger w-full sm:w-auto px-4 py-2.5 font-pixel-title text-[10px] uppercase cursor-pointer disabled:opacity-50"
                >
                  {excluindo ? 'Excluindo...' : 'Sim, excluir'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

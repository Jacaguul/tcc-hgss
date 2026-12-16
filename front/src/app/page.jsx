'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loginUsuario } from '@/services/api';
import HgssPixelBackground from '@/components/backgrounds/HgssPixelBackground';
import '@/styles/hgss.css';

function PixelPokeball({ className = '' }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="24"
      height="24"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {/* Outer black border */}
      <rect x="5" y="1" width="6" height="1" fill="#181622" />
      <rect x="3" y="2" width="2" height="1" fill="#181622" />
      <rect x="11" y="2" width="2" height="1" fill="#181622" />
      <rect x="2" y="3" width="1" height="2" fill="#181622" />
      <rect x="13" y="3" width="1" height="2" fill="#181622" />
      <rect x="1" y="5" width="1" height="6" fill="#181622" />
      <rect x="14" y="5" width="1" height="6" fill="#181622" />
      <rect x="2" y="11" width="1" height="2" fill="#181622" />
      <rect x="13" y="11" width="1" height="2" fill="#181622" />
      <rect x="3" y="13" width="2" height="1" fill="#181622" />
      <rect x="11" y="13" width="2" height="1" fill="#181622" />
      <rect x="5" y="14" width="6" height="1" fill="#181622" />

      {/* Top red half */}
      <rect x="5" y="2" width="6" height="1" fill="#ef4444" />
      <rect x="3" y="3" width="10" height="2" fill="#ef4444" />
      <rect x="2" y="5" width="12" height="2" fill="#dc2626" />
      {/* Shine pixel */}
      <rect x="4" y="3" width="2" height="2" fill="#fca5a5" />

      {/* Center band */}
      <rect x="2" y="7" width="12" height="2" fill="#181622" />

      {/* Bottom white half */}
      <rect x="2" y="9" width="12" height="2" fill="#e2e8f0" />
      <rect x="3" y="11" width="10" height="2" fill="#ffffff" />
      <rect x="5" y="13" width="6" height="1" fill="#cbd5e1" />

      {/* Center button */}
      <rect x="6" y="6" width="4" height="4" fill="#181622" />
      <rect x="7" y="7" width="2" height="2" fill="#ffffff" />
    </svg>
  );
}

function PixelSparkle({ color = '#fde047', className = '' }) {
  return (
    <svg
      viewBox="0 0 9 9"
      width="16"
      height="16"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="0" width="1" height="9" fill={color} />
      <rect x="0" y="4" width="9" height="1" fill={color} />
      <rect x="3" y="3" width="3" height="3" fill="#ffffff" />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [campoAtivo, setCampoAtivo] = useState('email');
  const [bgTheme, setBgTheme] = useState('dual');

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');
    setCarregando(true);

    try {
      const data = await loginUsuario({
        email: email.trim(),
        senha,
      });

      if (data.token) {
        localStorage.setItem('token', data.token);
      }

      if (data.usuario) {
        localStorage.setItem('usuario', JSON.stringify(data.usuario));
      }

      router.push('/home');
    } catch (error) {
      setErro(error.message || 'Erro de conexão com o servidor.');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className="hgss-page relative min-h-screen w-full flex flex-col items-center justify-between px-4 py-6 sm:py-8 overflow-hidden select-none">
      {/* Animated Johto HGSS Pixel-Art Canvas Background */}
      <HgssPixelBackground theme={bgTheme} />

      {/* TOP HEADER: TEAM BUILDER HGSS */}
      <header className="relative z-10 w-full max-w-3xl flex flex-col items-center text-center pt-1 sm:pt-3">
        <div className="hgss-title-wrap flex flex-col items-center">
          <div className="flex items-center justify-center gap-2 sm:gap-4 mb-2">
            <PixelSparkle color="#fde047" className="hgss-sparkle hidden sm:block" />
            <span className="font-pixel-title text-[10px] sm:text-xs tracking-[0.2em] uppercase text-[#fef3c7] drop-shadow-[2px_2px_0_#181622]">
              For HeartGold &amp; SoulSilver Trainers
            </span>
            <PixelSparkle
              color="#cbd5e1"
              className="hgss-sparkle hidden sm:block [animation-delay:0.7s]"
            />
          </div>

          <h1 className="font-pixel-title text-lg sm:text-3xl md:text-4xl leading-relaxed tracking-wider flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-3 gap-y-1.5">
            <span className="hgss-title-main">Team Builder</span>
            <span className="inline-flex items-center">
              <span className="hgss-text-hg">HG</span>
              <span className="hgss-text-ss">SS</span>
            </span>
          </h1>

          {/* Metallic Gold-to-Silver Pixel Divider */}
          <div className="hgss-title-bar w-52 max-w-[82vw] sm:w-96 mt-2.5 sm:mt-3" />
        </div>
      </header>

      {/* CENTER LOGIN DIALOG (GEN IV POKÉGEAR / TRAINER CARD STYLE) */}
      <section className="relative z-10 w-full max-w-md my-4 sm:my-6 px-0.5 sm:px-0">
        <div className="hgss-window">
          {/* Top Bar */}
          <div className="hgss-window-header px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <PixelPokeball
                className={carregando ? 'hgss-pokeball-spin' : 'hgss-pokeball-wobble'}
              />
              <h2 className="font-pixel-title text-xs sm:text-sm text-[#fffef5] tracking-wider drop-shadow-[2px_2px_0_#181622]">
                TRAINER LOGIN
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 bg-[#ffd53d] border-2 border-[#181622]" />
              <span className="inline-block w-2.5 h-2.5 bg-[#e2e8f0] border-2 border-[#181622]" />
            </div>
          </div>

          {/* Dialog Body */}
          <div className="p-4 sm:p-6">
            <p className="font-pixel-body text-lg sm:text-2xl text-[#3c3a4d] mb-4 sm:mb-5 leading-snug border-b-2 border-dashed border-[#c9c3ad] pb-2.5 sm:pb-3">
              Identifique-se para acessar seus times de Johto!
            </p>

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* E-mail Field */}
              <div>
                <label
                  htmlFor="email"
                  className="font-pixel-title text-[10px] sm:text-xs text-[#262432] mb-2 flex items-center gap-2 uppercase tracking-wider"
                >
                  <span
                    className={`text-[#d97706] ${
                      campoAtivo === 'email' ? 'hgss-cursor opacity-100' : 'opacity-0'
                    }`}
                  >
                    ▶
                  </span>
                  E-mail
                </label>
                <div className="hgss-input-wrap px-3 py-2">
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onFocus={() => setCampoAtivo('email')}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="treinador@johto.com"
                    className="hgss-input select-text"
                  />
                </div>
              </div>

              {/* Password Field */}
              <div>
                <label
                  htmlFor="senha"
                  className="font-pixel-title text-[10px] sm:text-xs text-[#262432] mb-2 flex items-center gap-2 uppercase tracking-wider"
                >
                  <span
                    className={`text-[#3b5998] ${
                      campoAtivo === 'senha' ? 'hgss-cursor opacity-100' : 'opacity-0'
                    }`}
                  >
                    ▶
                  </span>
                  Senha
                </label>
                <div className="hgss-input-wrap px-3 py-2">
                  <input
                    id="senha"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={senha}
                    onFocus={() => setCampoAtivo('senha')}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="••••••••"
                    className="hgss-input select-text"
                  />
                </div>
              </div>

              {/* Error Dialog */}
              {erro && (
                <div
                  role="alert"
                  className="hgss-error-box p-3 flex items-start gap-2.5"
                >
                  <span className="font-pixel-title text-xs bg-[#dc2626] text-white px-1.5 py-0.5 border-2 border-[#7f1d1d] shrink-0">
                    !
                  </span>
                  <p className="font-pixel-body text-xl leading-tight">{erro}</p>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={carregando}
                onMouseEnter={() => setCampoAtivo('submit')}
                onFocus={() => setCampoAtivo('submit')}
                className="hgss-btn-primary w-full py-3.5 px-4 font-pixel-title text-xs sm:text-sm tracking-wider uppercase flex items-center justify-center gap-3 cursor-pointer disabled:cursor-not-allowed"
              >
                {carregando ? (
                  <>
                    <PixelPokeball className="w-5 h-5 hgss-pokeball-spin" />
                    <span>ENTRANDO...</span>
                  </>
                ) : (
                  <>
                    <span className="hgss-cursor text-[#fff7b2]">▶</span>
                    <span>ENTRAR</span>
                  </>
                )}
              </button>

              {/* Register Menu Link */}
              <Link
                href="/cadastro"
                onMouseEnter={() => setCampoAtivo('cadastro')}
                className="hgss-menu-link group w-full py-2.5 px-3 flex items-center justify-center gap-2 text-center"
              >
                <span className="font-pixel-title text-[10px] text-[#3b5998] opacity-0 group-hover:opacity-100 transition-opacity duration-200 hgss-cursor">
                  ▶
                </span>
                <span className="font-pixel-body text-xl text-[#262432] group-hover:text-[#1e3a8a] transition-colors duration-200">
                  Não tem uma conta?{' '}
                  <strong className="underline decoration-2 underline-offset-4">
                    Cadastre-se
                  </strong>
                </span>
              </Link>
            </form>
          </div>

          {/* Bottom Dialog Status Bar */}
          <div className="px-5 py-2 bg-[#ebe7d5] border-t-4 border-[#d6d0b8] flex items-center justify-between">
            <span className="font-pixel-title text-[10px] text-[#dc2626] hgss-blink">
              ▼
            </span>
          </div>
        </div>
      </section>

      {/* BOTTOM BAR: INTERACTIVE THEME SWITCHER & RETRO PROMPT */}
      <footer className="relative z-10 w-full max-w-3xl flex flex-col sm:flex-row items-center justify-between gap-3 pb-1">
        <p className="font-pixel-title text-[9px] sm:text-[10px] text-[#f8fafc] drop-shadow-[2px_2px_0_#181622] tracking-widest uppercase">
          <span className="hgss-blink text-[#ffd53d] mr-2">●</span>
          BELL TOWER &amp; WHIRL ISLANDS
        </p>

        {/* Interactive Scenery Mode Toggle */}
        <div
          className="flex items-center gap-2"
          role="group"
          aria-label="Selecionar cenário de fundo"
        >
          <button
            type="button"
            onClick={() => setBgTheme('hg')}
            className={`hgss-mode-btn px-2.5 py-1.5 font-pixel-title text-[9px] cursor-pointer ${
              bgTheme === 'hg'
                ? 'bg-[#f59e0b] text-[#fffbeb]'
                : 'bg-[#262432]/90 text-[#fcd34d] hover:bg-[#3a364a]'
            }`}
          >
            HG
          </button>
          <button
            type="button"
            onClick={() => setBgTheme('dual')}
            className={`hgss-mode-btn px-2.5 py-1.5 font-pixel-title text-[9px] cursor-pointer ${
              bgTheme === 'dual'
                ? 'bg-gradient-to-r from-[#d97706] to-[#475569] text-white'
                : 'bg-[#262432]/90 text-[#f8fafc] hover:bg-[#3a364a]'
            }`}
          >
            HGSS
          </button>
          <button
            type="button"
            onClick={() => setBgTheme('ss')}
            className={`hgss-mode-btn px-2.5 py-1.5 font-pixel-title text-[9px] cursor-pointer ${
              bgTheme === 'ss'
                ? 'bg-[#64748b] text-white'
                : 'bg-[#262432]/90 text-[#cbd5e1] hover:bg-[#3a364a]'
            }`}
          >
            SS
          </button>
        </div>
      </footer>
    </main>
  );
}

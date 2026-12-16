/* Curso Chopin — aplicação do site (sem dependências). */
(() => {
  'use strict';
  const C = window.CURSO;
  const AULAS = new Map([...C.aulas, ...(C.aulasProva || []), ...(C.aulasRubato || [])].map(a => [a.id, a]));
  const PROVAS = C.provas || [];
  const ORDEM = C.aulas.map(a => a.id);
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PRETAS = new Set([1, 3, 6, 8, 10]);
  const ehPreta = m => PRETAS.has(((m % 12) + 12) % 12);
  const NOMES = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];
  const nomeMidi = m => NOMES[m % 12] + (Math.floor(m / 12) - 1);
  const idTexto = id => id.replace('-', '.');
  let rotuloAula = id => 'aula ' + idTexto(id); // redefinido na seção de músicas
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const agoraS = () => performance.now() / 1000;
  const rotuloNota = n => (n.m % 12 === 0 && n.n === 'Dó') ? 'Dó' + (Math.floor(n.m / 12) - 1) : n.n;
  const rgbaHex = (hex, a) => {
    let h = String(hex).trim().replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return Number.isNaN(n) ? `rgba(255,255,255,${a})` : `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const ELOGIOS = ['Boa!', 'Muito bem!', 'Isso aí!', 'Perfeito!', 'Mandou bem!'];
  const VERDE_PALCO = '#4CC38A'; // o palco das notas é escuro nos dois temas
  const DINAMICAS = [[0.3, 'pp', 'bem suave'], [0.45, 'p', 'suave'], [0.6, 'mp', 'meio suave'], [0.72, 'mf', 'meio forte'], [0.88, 'f', 'forte'], [1.01, 'ff', 'bem forte']];
  const dinamicaDe = v => DINAMICAS.find(d => v < d[0]) || DINAMICAS[DINAMICAS.length - 1];
  const temDinamica = aula => (aula.metricas || []).includes('dinamica');

  /* ------------------------------------------------------------ armazenamento */
  const store = {
    get(k, d) { try { const v = localStorage.getItem('cursoChopin.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('cursoChopin.' + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } }
  };
  const estado = {
    sessoes: store.get('sessoes', []),
    status: store.get('status', {}),
    prefs: Object.assign({ tempo: 1, tempoMusica: 0.6, metronomo: false, nomes: false, repetir: false, partitura: true, fluxo: true }, store.get('prefs', {})),
    musicas: store.get('musicas', []),
    jornada: store.get('jornada', null),
    niveisVistos: store.get('niveisVistos', []),
    provas: store.get('provas', {}),
    ouvido: store.get('ouvido', null)
  };
  const salvar = () => { store.set('sessoes', estado.sessoes); store.set('status', estado.status); store.set('prefs', estado.prefs); store.set('musicas', estado.musicas); store.set('jornada', estado.jornada); store.set('niveisVistos', estado.niveisVistos); store.set('provas', estado.provas); store.set('ouvido', estado.ouvido); };
  const hojeStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  function statusAula(id) {
    const a = AULAS.get(id);
    if (a && a.tipo === 'repertorio') {
      const m = musicaDaPeca(a.peca); if (!m) return 'nova';
      const { feitas, total } = progressoMusica(m);
      return total && feitas >= total ? 'ok' : (feitas || estado.sessoes.some(s => s.aula.startsWith('m:' + m.id + ':'))) ? 'andamento' : 'nova';
    }
    const st = estado.status[id];
    if (st && st.concluida) return 'ok';
    if (estado.sessoes.some(s => s.aula === id)) return 'andamento';
    return 'nova';
  }
  function proximaAula() {
    for (const id of ORDEM) if (statusAula(id) !== 'ok') return id;
    return ORDEM[ORDEM.length - 1];
  }
  /* ------------------------------------------------------------ provas de nível e tranca entre níveis */
  const nivelDaAula = id => { const a = AULAS.get(id); if (!a) return 0; if (a.prova) return a.prova; const m = C.modulos.find(x => x.n === a.modulo); return m ? (m.nivel || 0) : 0; };
  const provaDe = n => PROVAS.find(p => p.nivel === n);
  const provaPassada = n => !!(estado.provas[n] && estado.provas[n].concluida);
  const itemProvaOk = id => Object.values(estado.provas).some(p => p.itens && p.itens[id]);
  function nivelCompleto(n) { const ids = C.aulas.filter(a => nivelDaAula(a.id) === n).map(a => a.id); return ids.length > 0 && ids.every(id => statusAula(id) === 'ok'); }
  function provaPendente(n) { return provaDe(n) && nivelCompleto(n) && !provaPassada(n); }
  function aulaTrancada(id) { const n = nivelDaAula(id); return n > 1 && !!provaDe(n - 1) && !provaPassada(n - 1); }
  function marcarItemProva(id) {
    const a = AULAS.get(id); if (!a || !a.prova) return;
    const p = estado.provas[a.prova] = estado.provas[a.prova] || { itens: {} };
    p.itens[id] = hojeStr();
    const pr = provaDe(a.prova);
    if (pr && pr.itens.every(it => p.itens[it.id]) && !p.concluida) p.concluida = hojeStr();
    salvar();
  }
  function registrarSessao(s) {
    if (Jornada.ativa) s.jornada = true;
    estado.sessoes.push(s);
    if (estado.sessoes.length > 5000) estado.sessoes.splice(0, estado.sessoes.length - 5000);
    salvar();
    Nuvem.agendar();
  }


  /* ------------------------------------------------------------ nuvem (Supabase) */
  const idSessao = s => s.quando + '|' + s.aula;
  // duas sessões com a mesma chave (mesmo instante e mesma aula) quebram o envio em lote para a nuvem
  // ("ON CONFLICT DO UPDATE command cannot affect row a second time"): fica só uma, de preferência a que tem resultado
  function semDuplicadas(lista) {
    const por = new Map();
    for (const s of lista) { const k = idSessao(s); const atual = por.get(k); if (!atual || (!atual.r && s.r)) por.set(k, s); }
    return [...por.values()];
  }
  if (semDuplicadas(estado.sessoes).length !== estado.sessoes.length) { estado.sessoes = semDuplicadas(estado.sessoes); }
  // músicas: o id é a chave na nuvem, então também não pode repetir no mesmo lote (fica a cópia mais recente)
  function musicasSemDuplicadas(lista) {
    const por = new Map();
    for (const m of lista) { const atual = por.get(m.id); if (!atual || (m.atualizado_em || '') >= (atual.atualizado_em || '')) por.set(m.id, m); }
    return [...por.values()];
  }
  if (Array.isArray(estado.musicas) && musicasSemDuplicadas(estado.musicas).length !== estado.musicas.length) { estado.musicas = musicasSemDuplicadas(estado.musicas); }
  const Nuvem = {
    cli: null, usuario: null, estado: 'sem-config', erro: '', email: store.get('nuvemEmail', ''),
    ultima: store.get('nuvemUltima', null), ocupada: false, timer: null,
    iniciar() {
      const cfg = window.CURSO_NUVEM || {};
      if (!cfg.url || !cfg.chave || !window.supabase || !window.supabase.createClient) { this.estado = 'sem-config'; return; }
      try {
        this.cli = window.supabase.createClient(cfg.url, cfg.chave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'cursoChopin.auth' } });
      } catch (e) { this.estado = 'sem-config'; return; }
      this.estado = 'fora';
      this.cli.auth.onAuthStateChange((ev, sessao) => {
        this.usuario = sessao ? sessao.user : null;
        if (!this.usuario) this.estado = 'fora'; else if (this.estado === 'fora') this.estado = 'ligada';
        this.avisar();
      });
      this.cli.auth.getSession().then(({ data }) => {
        this.usuario = data && data.session ? data.session.user : null;
        this.estado = this.usuario ? 'ligada' : 'fora';
        this.avisar();
        if (this.usuario) this.sincronizar();
      }).catch(() => {});
      window.addEventListener('online', () => this.agendar());
    },
    get logado() { return !!(this.cli && this.usuario); },
    avisar() { document.dispatchEvent(new CustomEvent('nuvem-estado')); },
    agendar() { if (!this.logado) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.sincronizar(), 500); },
    traduzir(e) {
      const m = String((e && (e.message || e.error_description || e.msg)) || e || '');
      if (/invalid login credentials|invalid_grant/i.test(m)) return 'E-mail ou senha errados. Se é a primeira vez, use "Criar conta".';
      if (/email not confirmed/i.test(m)) return 'Esta conta foi criada com a confirmação por e-mail ligada. No Supabase, em Authentication → Users, apague esse usuário e crie a conta de novo aqui.';
      if (/already registered|already been registered|user already exists/i.test(m)) return 'Esse e-mail já tem conta. Use "Entrar".';
      if (/signups? not allowed|signup is disabled/i.test(m)) return 'Criar contas está desligado no Supabase. Use "Entrar" com a conta que você já criou.';
      if (/password should be|weak password|at least/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
      if (/rate limit|too many|seconds/i.test(m)) return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
      if (/musicas/i.test(m) && /does not exist|schema cache|relation|not find/i.test(m))
        return 'As aulas estão salvas na nuvem. Para guardar também as músicas, rode o arquivo ferramentas/supabase-musicas.sql no SQL Editor do Supabase e toque em Sincronizar agora.';
      if (/cannot affect row a second time/i.test(m))
        return 'A nuvem recebeu duas linhas com a mesma chave no mesmo envio ' + (m.match(/^\[[^\]]+\]/) || [''])[0] + '. Recarregue a página e toque em Sincronizar agora; se continuar, copie esta mensagem inteira: ' + m;
      if (/fetch|network|load failed|offline/i.test(m) || !navigator.onLine)
        return 'Sem conexão com a nuvem agora. Seus dados continuam salvos neste aparelho e sobem quando ela voltar. Se isso durar mais de um dia, abra o painel do Supabase: projetos gratuitos parados por uma semana são pausados e precisam ser restaurados lá.';
      return 'A nuvem respondeu com um erro: ' + m;
    },
    async entrar(email, senha) {
      this.email = email.trim(); store.set('nuvemEmail', this.email);
      const { data, error } = await this.cli.auth.signInWithPassword({ email: this.email, password: senha });
      if (error) throw error;
      this.usuario = data.user; this.estado = 'ligada';
      await this.sincronizar(true);
    },
    async criarConta(email, senha) {
      this.email = email.trim(); store.set('nuvemEmail', this.email);
      const { data, error } = await this.cli.auth.signUp({ email: this.email, password: senha });
      if (error) throw error;
      if (!data.session) throw new Error('CONFIRMACAO_LIGADA');
      this.usuario = data.user; this.estado = 'ligada';
      await this.sincronizar(true);
    },
    rotular(e, tabela) { try { e.message = `[${tabela}] ` + (e.message || ''); } catch (x) { /* mensagem só leitura */ } return e; },
    async sincronizarMusicas(uid) {
      const { data, error } = await this.cli.from('musicas').select('id,dados,atualizado_em');
      if (error) throw error;
      let mudou = false;
      (data || []).forEach(r => {
        const local = estado.musicas.find(x => x.id === r.id);
        const remota = Date.parse(r.atualizado_em) || 0, loc = local ? (Date.parse(local.atualizado_em) || 0) : -1;
        if (!local || (remota > loc && local.sync !== false) || (remota > loc + 1000)) {
          const nova = Object.assign({}, r.dados, { sync: true });
          if (local) Object.assign(local, nova); else estado.musicas.push(nova);
          mudou = true;
        }
      });
      if (musicasSemDuplicadas(estado.musicas).length !== estado.musicas.length) { estado.musicas = musicasSemDuplicadas(estado.musicas); salvar(); }
      if (concluirPedidos()) mudou = true;
      const pend = estado.musicas.filter(x => x.sync === false);
      if (pend.length) {
        const linhas = musicasSemDuplicadas(pend).map(x => { const d = Object.assign({}, x); delete d.sync; return { user_id: uid, id: x.id, titulo: x.titulo, dados: d, removida: !!x.removida, atualizado_em: x.atualizado_em }; });
        const { error: e2 } = await this.cli.from('musicas').upsert(linhas, { onConflict: 'user_id,id' });
        if (e2) throw this.rotular(e2, 'músicas');
        pend.forEach(x => { x.sync = true; });
        mudou = true;
      }
      if (mudou) { cachePlanos.clear(); salvar(); document.dispatchEvent(new CustomEvent('musicas-mudaram')); }
    },
    async sair() { await this.cli.auth.signOut(); this.usuario = null; this.estado = 'fora'; this.avisar(); },
    async sincronizar(baixarTudo) {
      if (!this.logado || this.ocupada) return;
      this.ocupada = true; this.estado = 'sincronizando'; this.avisar();
      try {
        const uid = this.usuario.id;
        if (baixarTudo || !store.get('nuvemBaixou.' + uid, false)) {
          let de = 0, linhas = [];
          for (;;) {
            const { data, error } = await this.cli.from('sessoes').select('id,dados').order('quando').range(de, de + 999);
            if (error) throw error;
            linhas = linhas.concat(data || []);
            if (!data || data.length < 1000) break;
            de += 1000;
          }
          const vistos = new Set(estado.sessoes.map(idSessao));
          linhas.forEach(r => { if (!vistos.has(r.id) && r.dados && r.dados.quando) { estado.sessoes.push(Object.assign({}, r.dados, { sync: true })); vistos.add(r.id); } });
          estado.sessoes.sort((a, b) => a.quando.localeCompare(b.quando));
          const { data: st, error: e2 } = await this.cli.from('status_aulas').select('dados').maybeSingle();
          if (e2) throw e2;
          if (st && st.dados) for (const [k, v] of Object.entries(st.dados)) if (!estado.status[k]) estado.status[k] = v;
          store.set('nuvemBaixou.' + uid, true);
          salvar();
        }
        if (semDuplicadas(estado.sessoes).length !== estado.sessoes.length) { estado.sessoes = semDuplicadas(estado.sessoes); salvar(); }
        const pend = estado.sessoes.filter(x => !x.sync);
        for (let i = 0; i < pend.length; i += 200) {
          const lote = pend.slice(i, i + 200);
          const linhas = semDuplicadas(lote).map(x => { const d = Object.assign({}, x); delete d.sync; return { user_id: uid, id: idSessao(x), quando: x.quando, aula: x.aula, dados: d }; });
          const { error } = await this.cli.from('sessoes').upsert(linhas, { onConflict: 'user_id,id' });
          if (error) throw this.rotular(error, 'sessões');
          lote.forEach(x => { x.sync = true; });
          salvar();
        }
        const { error: e3 } = await this.cli.from('status_aulas').upsert({ user_id: uid, dados: estado.status, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id' });
        if (e3) throw this.rotular(e3, 'status das aulas');
        this.ultima = new Date().toISOString(); store.set('nuvemUltima', this.ultima);
        this.erro = ''; this.estado = 'ligada';
        try { await this.sincronizarMusicas(uid); }
        catch (e) { this.erro = this.traduzir(e); this.estado = 'erro'; }
      } catch (e) {
        this.erro = this.traduzir(e); this.estado = 'erro';
      } finally {
        this.ocupada = false; this.avisar();
      }
    }
  };

  /* ------------------------------------------------------------ som */
  const Som = {
    ctx: null,
    iniciar() {
      // iPhone/iPad: sem isso, o modo silencioso deixa o som do site mudo
      try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* nada */ }
      if (!this.destravado && /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
        this.destravado = true;
        try { const a = new Audio('data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA'); a.loop = true; a.setAttribute('playsinline', ''); a.play().catch(() => {}); this.silencio = a; } catch (e) { /* nada */ }
      }
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.saida = this.ctx.createDynamicsCompressor();
        this.mestre = this.ctx.createGain();
        this.mestre.gain.value = 0.7;
        this.mestre.connect(this.saida);
        this.saida.connect(this.ctx.destination);
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      if (!this.ligado) { this.ligado = true; document.dispatchEvent(new CustomEvent('som-ligado')); }
      this.carregarPiano();
      return this.ctx;
    },
    // amostras reais de piano (Salamander Grand, Yamaha C5): uma a cada terça menor, as outras notas por transposição
    amostras: new Map(), bytes: new Map(), carregando: false, falhas: 0,
    get temPiano() { return this.amostras.size >= 30; },
    get podeCarregar() { return location.protocol !== 'file:'; },
    NOMES_AMOSTRAS: ['A0', 'C1', 'Ds1', 'Fs1', 'A1', 'C2', 'Ds2', 'Fs2', 'A2', 'C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4', 'Fs4', 'A4', 'C5', 'Ds5', 'Fs5', 'A5', 'C6', 'Ds6', 'Fs6', 'A6', 'C7', 'Ds7', 'Fs7', 'A7', 'C8'],
    // as mais usadas primeiro (região central), depois o resto
    get ordemAmostras() { return this.NOMES_AMOSTRAS.map((n, i) => ({ n, m: 21 + i * 3 })).sort((a, b) => Math.abs(a.m - 64) - Math.abs(b.m - 64)); },
    // baixa os arquivos assim que a página abre (antes de qualquer toque), para o piano já estar pronto no primeiro "Ouvir"
    prebuscar() {
      if (this.prebuscando || !this.podeCarregar) return;
      this.prebuscando = true;
      (async () => {
        for (const { n, m } of this.ordemAmostras) {
          if (this.bytes.has(m) || this.amostras.has(m)) continue;
          try {
            const r = await fetch('audio/piano/' + n + '.mp3');
            if (!r.ok) throw new Error(r.status);
            this.bytes.set(m, await r.arrayBuffer());
          } catch (e) { this.falhas++; }
        }
        this.prebuscando = false;
        if (this.ctx) this.carregarPiano();
      })();
    },
    carregarPiano() {
      if (this.carregando || this.temPiano || !this.ctx || !this.podeCarregar) return;
      this.carregando = true;
      (async () => {
        for (const { n, m } of this.ordemAmostras) {
          if (this.amostras.has(m)) continue;
          try {
            let b = this.bytes.get(m);
            if (!b) { const r = await fetch('audio/piano/' + n + '.mp3'); if (!r.ok) throw new Error(r.status); b = await r.arrayBuffer(); }
            this.amostras.set(m, await this.ctx.decodeAudioData(b.slice(0)));
            this.bytes.delete(m);
          } catch (e) { this.falhas++; /* sem essa amostra: as vizinhas cobrem por transposição */ }
        }
        this.carregando = false;
        document.dispatchEvent(new CustomEvent('piano-carregado'));
      })();
    },
    // promessa que resolve quando o piano gravado está pronto (ou depois de `ms`, para não travar quem está sem rede)
    pronto(ms = 2500) {
      if (this.temPiano || !this.podeCarregar || (!this.carregando && !this.prebuscando && this.ctx)) return Promise.resolve(this.temPiano);
      return new Promise(res => {
        let fim = false; const ok = () => { if (fim) return; fim = true; document.removeEventListener('piano-carregado', ok); res(this.temPiano); };
        document.addEventListener('piano-carregado', ok);
        setTimeout(ok, ms);
      });
    },
    get descricao() { return (this.temPiano || this.bytes.size >= 30) ? 'piano gravado' : this.amostras.size ? `piano gravado (${this.amostras.size} de 30 amostras)` : (this.carregando || this.prebuscando) ? 'carregando o piano…' : 'sintetizado'; },
    amostraPara(m) {
      let melhor = null, dist = Infinity;
      for (const k of this.amostras.keys()) { const d = Math.abs(k - m); if (d < dist) { dist = d; melhor = k; } }
      return melhor === null || dist > 6 ? null : melhor;
    },
    get precisaToque() {
      // iPhone/iPad (e Macs com tela de toque): o som só sai depois de um toque do usuário
      const toque = 'ontouchend' in document || navigator.maxTouchPoints > 1;
      return toque && (!this.ligado || (this.ctx && this.ctx.state !== 'running'));
    },
    confirmar() {
      // três notas da posição de Chopin, para a pessoa ouvir que o som está ligado
      const ctx = this.iniciar(); if (!ctx) return;
      this.pronto(1500).then(() => [64, 68, 71].forEach((m, i) => this.nota(m, ctx.currentTime + 0.05 + i * 0.18, 0.5, 0.6)));
    },
    nota(m, quando, dur, v = 0.7) {
      const ctx = this.ctx; if (!ctx) return;
      const base = this.amostraPara(m);
      if (base !== null) {
        // piano gravado: a amostra mais próxima, transposta; a força muda o volume e o brilho, como numa tecla de verdade
        const src = ctx.createBufferSource(); src.buffer = this.amostras.get(base);
        src.playbackRate.value = Math.pow(2, (m - base) / 12);
        const g = ctx.createGain(); const filtro = ctx.createBiquadFilter();
        filtro.type = 'lowpass'; filtro.frequency.value = 1200 + Math.pow(v, 1.5) * 14000;
        const vol = 0.12 + 0.88 * Math.pow(v, 1.3);
        const fim = quando + Math.max(dur, 0.12);
        g.gain.setValueAtTime(vol, quando);
        g.gain.setValueAtTime(vol, fim);
        g.gain.setTargetAtTime(0.0001, fim, 0.09); // abafador: a nota some quando a tecla sobe
        src.connect(filtro); filtro.connect(g); g.connect(this.mestre);
        src.start(quando); src.stop(fim + 0.6);
        return;
      }
      const f = 440 * Math.pow(2, (m - 69) / 12);
      const g = ctx.createGain();
      const filtro = ctx.createBiquadFilter();
      filtro.type = 'lowpass';
      filtro.frequency.value = Math.min(12000, 900 + f * 2 + v * 3500);
      const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
      const g2 = ctx.createGain(); g2.gain.value = 0.22;
      o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(filtro); filtro.connect(this.mestre);
      const pico = 0.06 + 0.3 * v;
      const fim = quando + Math.max(dur, 0.09);
      const t1 = quando + 0.006;
      const t2 = Math.min(quando + 0.22, fim);
      const queda = 1.1 + Math.max(0, (84 - m) / 28);
      g.gain.setValueAtTime(0.0001, quando);
      g.gain.exponentialRampToValueAtTime(pico, t1);
      g.gain.exponentialRampToValueAtTime(pico * 0.4, Math.max(t2, t1 + 0.01));
      if (fim > t2 + 0.01) g.gain.exponentialRampToValueAtTime(Math.max(0.0002, pico * 0.4 * Math.exp(-(fim - t2) / queda)), fim);
      g.gain.setTargetAtTime(0.0001, fim, 0.05);
      o1.start(quando); o2.start(quando); o1.stop(fim + 0.4); o2.stop(fim + 0.4);
    },
    clique(quando, forte) {
      const ctx = this.ctx; if (!ctx) return;
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'square'; o.frequency.value = forte ? 1660 : 1100;
      g.gain.setValueAtTime(0.0001, quando);
      g.gain.exponentialRampToValueAtTime(forte ? 0.16 : 0.1, quando + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, quando + 0.04);
      o.connect(g); g.connect(this.mestre); o.start(quando); o.stop(quando + 0.06);
    }
  };

  /* ------------------------------------------------------------ ligar o som (iPad/iPhone) */
  const AtivarSom = {
    el: null,
    montar() {
      if (this.el) return;
      this.el = document.createElement('div');
      this.el.id = 'ativar-som'; this.el.className = 'ativar-som'; this.el.hidden = true;
      this.el.innerHTML = `<button type="button" class="ativar-som-btn" aria-label="Ligar o som do curso">
          <span class="ativar-som-ico" aria-hidden="true">${ICONE_PLAY}</span>
          <span class="ativar-som-txt"><b>Toque aqui para ligar o som</b><span>O iPad só libera o áudio depois de um toque. Você vai ouvir três notas de confirmação.</span></span>
        </button>`;
      document.body.appendChild(this.el);
      this.el.querySelector('button').addEventListener('click', () => { Som.confirmar(); this.esconder(); });
      document.addEventListener('som-ligado', () => this.esconder());
      document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => this.conferir(), 300); });
    },
    conferir() {
      this.montar();
      if (Som.precisaToque) { if (Som.ctx && Som.ctx.state !== 'running') Som.ligado = false; this.el.hidden = false; }
      else this.esconder();
    },
    esconder() { if (this.el) this.el.hidden = true; }
  };

  /* ------------------------------------------------------------ narração */
  const Narr = {
    audio: null, temArquivo: new Map(), botao: null,
    verificar(id) {
      if (this.temArquivo.has(id)) return;
      this.temArquivo.set(id, null);
      if (location.protocol === 'file:') { this.temArquivo.set(id, false); return; }
      fetch('audio/' + id + '.m4a', { method: 'HEAD', cache: 'no-store' })
        .then(r => this.temArquivo.set(id, r.ok && !/text\/html/.test(r.headers.get('content-type') || '')))
        .catch(() => this.temArquivo.set(id, false));
    },
    parar() {
      if (this.audio) { this.audio.pause(); this.audio = null; }
      try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { /* nada */ }
      if (this.botao) { this.botao.dataset.tocando = 'false'; this.botao.innerHTML = ICONE_PLAY; this.botao.setAttribute('aria-label', 'Ouvir explicação'); }
      this.botao = null;
    },
    tocar(id, texto, botao) {
      const mesmo = this.botao === botao;
      this.parar();
      if (mesmo) return;
      this.botao = botao;
      botao.dataset.tocando = 'true'; botao.innerHTML = ICONE_PAUSA; botao.setAttribute('aria-label', 'Parar explicação');
      const acabou = () => { if (this.botao === botao) this.parar(); };
      if (this.temArquivo.get(id)) {
        this.audio = new Audio('audio/' + id + '.m4a');
        this.audio.onended = acabou;
        this.audio.play().catch(() => this.falar(texto, acabou));
      } else {
        this.falar(texto, acabou);
      }
    },
    falar(texto, acabou) {
      if (!('speechSynthesis' in window)) { acabou(); return; }
      const u = new SpeechSynthesisUtterance(texto);
      u.lang = 'pt-BR'; u.rate = 1;
      const v = vozPt();
      if (v) u.voice = v;
      u.onend = acabou; u.onerror = acabou;
      speechSynthesis.speak(u);
    }
  };
  function vozPt() {
    try {
      const vozes = speechSynthesis.getVoices();
      return vozes.find(x => /luciana/i.test(x.name)) || vozes.find(x => x.lang === 'pt-BR' || x.lang === 'pt_BR') || vozes.find(x => /^pt/i.test(x.lang)) || null;
    } catch (e) { return null; }
  }
  const espera = ms => new Promise(r => setTimeout(r, ms));

  /* ------------------------------------------------------------ aula guiada: fala por passo + demonstração */
  const Guia = {
    ativo: false, cancelado: false, pularPasso: false, atual: null, cache: new Map(),
    async falar(id, texto) {
      const ctx = Som.iniciar();
      let buf = this.cache.get(id);
      if (buf === undefined) {
        buf = null;
        if (ctx && location.protocol !== 'file:') {
          try {
            const r = await fetch('audio/' + id + '.m4a');
            if (r.ok && !/text\/html/.test(r.headers.get('content-type') || '')) buf = await ctx.decodeAudioData(await r.arrayBuffer());
          } catch (e) { buf = null; }
        }
        this.cache.set(id, buf);
      }
      if (this.cancelado || this.pularPasso) return;
      if (buf) {
        return new Promise(res => {
          const fonte = ctx.createBufferSource(); fonte.buffer = buf;
          fonte.connect(ctx.destination);
          let feito = false; const fim = () => { if (!feito) { feito = true; this.atual = null; res(); } };
          fonte.onended = fim;
          this.atual = { parar: () => { try { fonte.stop(); } catch (e) { /* já parou */ } fim(); } };
          fonte.start();
        });
      }
      if ('speechSynthesis' in window) {
        return new Promise(res => {
          const u = new SpeechSynthesisUtterance(texto);
          u.lang = 'pt-BR'; const v = vozPt(); if (v) u.voice = v;
          let feito = false; const fim = () => { if (!feito) { feito = true; this.atual = null; res(); } };
          u.onend = fim; u.onerror = fim;
          this.atual = { parar: () => { try { speechSynthesis.cancel(); } catch (e) { /* nada */ } fim(); } };
          speechSynthesis.speak(u);
          setTimeout(fim, 2500 + texto.length * 85); // alguns navegadores não avisam quando a voz termina
        });
      }
      return espera(1500 + texto.length * 60);
    },
    pular() { this.pularPasso = true; if (this.atual) this.atual.parar(); if (playerAtual) playerAtual.interromperTrecho(); },
    parar() { if (!this.ativo) return; this.cancelado = true; this.pular(); }
  };
  async function rodarGuia(a, pl) {
    Narr.parar();
    Guia.cancelado = false; Guia.ativo = true;
    rolar($('.palco', pl.raiz));
    try { if ('speechSynthesis' in window && !Guia.cache.size) speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) { /* iOS: destrava a voz dentro do toque */ }
    for (let i = 0; i < a.guia.length && !Guia.cancelado; i++) {
      const g = a.guia[i];
      Guia.pularPasso = false;
      barraGuia(a, i);
      pl.mostrarTeclas(g.mostrar);
      await Guia.falar(`aula-${a.id}-g${i + 1}`, g.fala);
      if (Guia.cancelado) break;
      if (g.tocar && !Guia.pularPasso) { await pl.tocarTrecho(g.tocar[0], g.tocar[1]); if (!Guia.cancelado) await espera(500); }
      else if (!Guia.pularPasso) await espera(350);
    }
    const terminou = !Guia.cancelado;
    Guia.ativo = false; Guia.cancelado = false;
    pl.mostrarTeclas(terminou ? a.guia[a.guia.length - 1].mostrar : null);
    barraGuia(a, -1, terminou);
  }
  function barraGuia(a, i, terminou) {
    const el = $('#guia-barra'); if (!el) return;
    if (i < 0) {
      el.innerHTML = `<button class="btn primario" type="button" data-guia="iniciar">▶ Aula guiada</button>
        <span class="aviso">${terminou ? 'Pronto. Agora toque em <b>▶ Praticar</b> e faça você.' : 'A narração explica cada passo e o teclado mostra junto: teclas acesas com os dedos e trechos tocados.'}</span>`;
      return;
    }
    el.innerHTML = `<div class="guia-passo"><span class="rotulo">Aula guiada · passo ${i + 1} de ${a.guia.length}</span>
        <p class="legenda">${esc(a.guia[i].fala)}</p></div>
      <div class="linha-botoes"><button class="btn" type="button" data-guia="pular">Pular ›</button><button class="btn" type="button" data-guia="parar">Parar</button></div>`;
  }


  /* ------------------------------------------------------------ fluxo automático: explica, guia, pratica, avança */
  const rolar = (el, block = 'center') => {
    if (!el) return;
    const ir = () => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect();
      const topo = $('.topo'); const altTopo = (topo && getComputedStyle(topo).display !== 'none') ? topo.offsetHeight : 0;
      let y = window.scrollY + r.top - altTopo - 12;
      if (block === 'center') y = window.scrollY + r.top - Math.max(altTopo + 12, (window.innerHeight - r.height) / 2);
      window.scrollTo({ top: Math.max(0, Math.round(y)), behavior: 'smooth' });
    };
    requestAnimationFrame(ir);
    // a página cresce quando as ilustrações carregam: por 3 s, cada mudança de altura refaz a rolagem
    if (rolar.ro) rolar.ro.disconnect(); clearTimeout(rolar.t);
    if ('ResizeObserver' in window) {
      let alt = document.body.scrollHeight;
      rolar.ro = new ResizeObserver(() => { if (document.body.scrollHeight !== alt) { alt = document.body.scrollHeight; ir(); } });
      rolar.ro.observe(document.body);
      rolar.t = setTimeout(() => { rolar.ro.disconnect(); rolar.ro = null; }, 3000);
    } else rolar.t = setTimeout(ir, 700);
  };
  const guiado = ligado => document.body.classList.toggle('guiado', !!ligado);
  const Fluxo = {
    ativo: false, pendente: null, timer: null, cancelado: false,
    ligado() { return estado.prefs.fluxo !== false; },
    parar() {
      this.cancelado = true; this.ativo = false; this.pendente = null;
      marcarBotaoGuiada(false);
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      Guia.parar(); if (Guia.atual) Guia.atual.parar();
      const b = $('#fluxo-barra'); if (b) b.remove();
      guiado(false);
    },
    async falar(id, texto) {
      Guia.cancelado = false; Guia.pularPasso = false; Guia.ativo = true;
      try { await Guia.falar(id, texto); } finally { Guia.ativo = false; }
      return !this.cancelado;
    },
    // começa quando o som estiver destravado; senão, espera o toque no cartão de som
    quandoPuder(fn) {
      if (!this.ligado()) return;
      if (!Som.ligado && navigator.userActivation && navigator.userActivation.hasBeenActive) Som.iniciar();
      if (Som.ligado) { fn(); return; }
      this.pendente = fn;
      const st = $('.status'); if (st) st.innerHTML = 'Toque em <b>Ligar o som</b> e a aula começa sozinha: explicação, demonstração e a sua vez.';
    },
    // aula prática: explicação (ou aula guiada) → praticar → resultado → avança ou repete
    async pratica(a, pl, aoPassar, semExplicacao) {
      this.parar(); Narr.parar(); this.cancelado = false; this.ativo = true;
      guiado(true);
      const raiz = pl.raiz;
      rolar($('.palco', raiz));
      pl.atualizarStatus('Explicação: ouça e veja as teclas acesas.');
      marcarBotaoGuiada(true);
      if (a.guia && a.guia.length) {
        // primeiro a explicação da aula, depois o passo a passo com as teclas acesas
        if (!semExplicacao && a.narracao) { await this.falar('aula-' + a.id, a.narracao); if (this.cancelado || !this.ativo) return; await espera(300); }
        await rodarGuia(a, pl);
      } else {
        const ev = pl.eventos[0];
        if (ev) pl.mostrarTeclas(ev.notas.filter(n => n.f).map(n => [n.m, n.f, n.h]));
        rolar($('.palco', raiz));
        await this.falar('aula-' + a.id, a.narracao);
      }
      if (this.cancelado || !this.ativo) return;
      await espera(400);
      if (this.cancelado) return;
      // sua vez: entra em Praticar e dispara a contagem
      const bPrat = $('[data-modo="praticar"]', raiz);
      if (bPrat) { this.clicando = true; bPrat.click(); this.clicando = false; }
      rolar($('.palco', raiz));
      pl.atualizarStatus('<b>Sua vez.</b> Toque o exercício no piano; o site espera cada nota.');
    },
    // depois do resultado
    async resultado(a, pl, r, opts) {
      if (!this.ativo || this.cancelado) return;
      rolar($('#resultado'));
      await espera(300);
      const passou = r.passou && !r.parcial;
      const seg = passou ? 6 : 5;
      const caixa = $('#resultado .resultado'); if (!caixa) return;
      const barra = document.createElement('div');
      barra.id = 'fluxo-barra'; barra.className = 'fluxo-barra';
      const titulo = passou ? (opts.ultimo ? 'Jornada concluída' : 'Próxima etapa') : 'Tentar de novo';
      barra.innerHTML = `<div class="fluxo-txt"><b>${titulo}</b> <span id="fluxo-quando">depois do feedback</span></div>
        <div class="linha-botoes">
          <button class="btn primario" type="button" data-fluxo="agora">${passou ? 'Agora →' : 'Tentar agora'}</button>
          <button class="btn" type="button" data-fluxo="repetir">↺ Repetir com a aula guiada</button>
          ${passou ? '' : '<button class="btn" type="button" data-fluxo="ouvir">Ouvir o trecho</button>'}
          <button class="btn" type="button" data-fluxo="parar">Parar o automático</button>
        </div>`;
      caixa.prepend(barra);
      let restante = seg;
      const avancar = () => {
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
        barra.remove();
        if (passou) { if (opts.aoPassar) opts.aoPassar(); }
        else { pl.reiniciar(); $('#resultado').innerHTML = ''; const bPrat = $('[data-modo="praticar"]', pl.raiz); if (bPrat) { this.clicando = true; bPrat.click(); this.clicando = false; } rolar($('.palco', pl.raiz)); }
      };
      barra.addEventListener('click', e => {
        const b = e.target.closest('[data-fluxo]'); if (!b) return;
        if (b.dataset.fluxo === 'agora') avancar();
        if (b.dataset.fluxo === 'repetir') { if (this.timer) clearInterval(this.timer); barra.remove(); pl.reiniciar(); $('#resultado').innerHTML = ''; this.pratica(a, pl, opts.aoPassar, true); }
        if (b.dataset.fluxo === 'ouvir') { if (this.timer) clearInterval(this.timer); barra.remove(); const bO = $('[data-modo="ouvir"]', pl.raiz); if (bO) { this.clicando = true; bO.click(); this.clicando = false; } rolar($('.palco', pl.raiz)); this.ativo = false; }
        if (b.dataset.fluxo === 'parar') { this.parar(); estado.prefs.fluxo = false; salvar(); const chk = $('#fluxo-chk'); if (chk) chk.checked = false; }
      });
      // espera o feedback falado terminar antes de contar
      await (this.feedbackAtual || Promise.resolve());
      if (this.cancelado || !barra.isConnected) return;
      const q = $('#fluxo-quando'); if (q) q.innerHTML = `em <span class="mono" id="fluxo-seg">${seg}</span> s`;
      this.timer = setInterval(() => {
        restante--; const s = $('#fluxo-seg'); if (s) s.textContent = restante;
        if (restante <= 0) avancar();
      }, 1000);
    }
  };
  document.addEventListener('som-ligado', () => { const f = Fluxo.pendente; Fluxo.pendente = null; if (f) setTimeout(f, 300); });
  // o primeiro toque em qualquer lugar destrava o som e dispara o fluxo pendente
  document.addEventListener('pointerdown', () => { if (Fluxo.pendente && !Som.ligado) Som.iniciar(); }, { capture: true, passive: true });

  const ICONE_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 2.5v11l9.5-5.5z"/></svg>';
  const ICONE_STOP = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect fill="currentColor" x="3" y="3" width="10" height="10" rx="1.5"/></svg>';
  const ICONE_PAUSA = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3.5 2.5h3.2v11H3.5zm5.8 0h3.2v11H9.3z"/></svg>';
  // o bloco do topo da aula: um botão que inicia a aula guiada (explicação lida, depois o passo a passo e a prática)
  function blocoAulaGuiada(a) {
    Narr.verificar('aula-' + a.id);
    const seg = Math.round((a.narracao || '').split(/\s+/).length / 2.6) + (a.guia || []).reduce((t, g) => t + Math.round(g.fala.split(/\s+/).length / 2.6) + 2, 0);
    return `<div class="narracao aula-guiada-topo">
      <button class="play" type="button" data-guiada="iniciar" aria-label="Iniciar a aula guiada">${ICONE_PLAY}</button>
      <div><span class="qual">Aula guiada: explicação, passo a passo e prática</span> <span class="suave mono">· ${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}</span></div>
      <details><summary>Ler o texto</summary><p>${esc(a.narracao || '')}</p></details>
    </div>`;
  }
  function marcarBotaoGuiada(ligado) {
    document.querySelectorAll('[data-guiada]').forEach(b => { b.dataset.estado = ligado ? 'tocando' : ''; b.innerHTML = ligado ? ICONE_STOP : ICONE_PLAY; b.setAttribute('aria-label', ligado ? 'Parar a aula guiada' : 'Iniciar a aula guiada'); });
  }
  function blocoNarracao(id, titulo, texto) {
    Narr.verificar(id);
    const seg = Math.round(texto.split(/\s+/).length / 2.6);
    return `<div class="narracao">
      <button class="play" type="button" data-narr="${esc(id)}" aria-label="Ouvir explicação">${ICONE_PLAY}</button>
      <div><span class="qual">${esc(titulo)}</span> <span class="suave mono">· ${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}</span></div>
      <details><summary>Ler o texto</summary><p>${esc(texto)}</p></details>
    </div>`;
  }
  const TEXTOS_NARR = new Map([['intro', C.intro], ...C.modulos.filter(m => m.narracao).map(m => ['modulo-' + m.n, m.narracao]), ...C.aulas.map(a => ['aula-' + a.id, a.narracao]), ...(C.ouvido ? [['ouvido', C.ouvido.narracao], ...Object.entries(C.ouvido.blocos).map(([k, b]) => ['ouvido-' + k, b.narracao])] : [])]);
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-narr]');
    if (!b) return;
    Som.iniciar();
    Narr.tocar(b.dataset.narr, TEXTOS_NARR.get(b.dataset.narr) || '', b);
  });

  /* ------------------------------------------------------------ MIDI */
  const Midi = {
    acesso: null, estado: 'pedir', nome: '', ouvintes: new Set(), teclas: new Map(),
    async iniciar(perguntar) {
      if (!navigator.requestMIDIAccess) { this.definir('sem-suporte'); return; }
      if (!perguntar) {
        try {
          const p = await navigator.permissions.query({ name: 'midi' });
          if (p.state !== 'granted') { this.definir('pedir'); return; }
        } catch (e) { this.definir('pedir'); return; }
      }
      try {
        this.acesso = await navigator.requestMIDIAccess({ sysex: false });
        this.acesso.onstatechange = () => this.ligar();
        this.ligar();
      } catch (e) { this.definir('negado'); }
    },
    ligar() {
      const entradas = [...this.acesso.inputs.values()].filter(i => i.state !== 'disconnected');
      entradas.forEach(i => { i.onmidimessage = ev => this.mensagem(ev.data, ev.timeStamp || performance.now()); });
      this.nome = entradas.map(i => i.name).join(', ');
      this.definir(entradas.length ? 'conectado' : 'sem-piano');
    },
    mensagem(d, ts) {
      const cmd = d[0] & 0xf0;
      if (cmd === 0x90 && d[2] > 0) { this.teclas.set(d[1], d[2]); this.emitir('on', d[1], d[2], ts); }
      else if (cmd === 0x80 || (cmd === 0x90 && d[2] === 0)) { this.teclas.delete(d[1]); this.emitir('off', d[1], 0, ts); }
      else if (cmd === 0xB0 && d[1] === 64) { const baixo = d[2] >= 64; if (baixo !== this.pedal) { this.pedal = baixo; this.emitir('pedal', 64, d[2], ts); } }
    },
    pedal: false,
    emitir(tipo, m, v, ts) { this.ouvintes.forEach(f => f(tipo, m, v, ts)); },
    definir(est) {
      this.estado = est;
      const pill = $('#pill-midi'), t = $('#pill-texto');
      pill.dataset.estado = est;
      t.textContent = {
        pedir: 'Conectar piano', conectado: 'Piano: ' + (this.nome || 'conectado'), 'sem-piano': 'Nenhum piano no cabo',
        'sem-suporte': 'Este navegador não lê MIDI', negado: 'MIDI bloqueado'
      }[est];
      pill.title = est === 'sem-suporte' ? 'No iPad, abra o curso no app MIDIWeb Browser. No Mac, use o Chrome.'
        : est === 'negado' ? 'Permita o acesso a MIDI nas configurações do navegador e recarregue.' : '';
      document.dispatchEvent(new CustomEvent('midi-estado'));
    }
  };
  $('#pill-midi').addEventListener('click', () => {
    Som.iniciar();
    if (Midi.estado === 'pedir' || Midi.estado === 'sem-piano') Midi.iniciar(true);
    else if (Midi.estado === 'sem-suporte') aviso('Este navegador não lê MIDI. No iPad, abra o curso no app MIDIWeb Browser; no Mac, use o Chrome.');
    else if (Midi.estado === 'negado') aviso('O acesso a MIDI foi bloqueado. Libere nas configurações do navegador e recarregue a página.');
  });
  function aviso(txt) {
    const st = $('.status');
    if (st) st.textContent = txt; else alertaInline(txt);
  }
  function alertaInline(txt) {
    let el = $('#aviso-global');
    if (!el) { el = document.createElement('p'); el.id = 'aviso-global'; el.className = 'aviso wrap'; $('main').prepend(el); }
    el.textContent = txt;
  }

  /* ------------------------------------------------------------ teclado (desenho) */
  function faixa(notas, minBrancas = 15) {
    let lo = Math.min(...notas.map(n => n.m)) - 1, hi = Math.max(...notas.map(n => n.m)) + 1;
    const brancas = () => { let c = 0; for (let m = lo; m <= hi; m++) if (!ehPreta(m)) c++; return c; };
    let lado = 0;
    while (brancas() < minBrancas) { if (lado++ % 2) lo--; else hi++; }
    while (ehPreta(lo)) lo--;
    while (ehPreta(hi)) hi++;
    return [lo, hi];
  }
  function geometria(lo, hi, w) {
    const brancas = [];
    for (let m = lo; m <= hi; m++) if (!ehPreta(m)) brancas.push(m);
    const ww = w / brancas.length, bw = ww * 0.6;
    const pos = new Map();
    brancas.forEach((m, i) => pos.set(m, { x: i * ww, w: ww, preta: false }));
    for (let m = lo; m <= hi; m++) if (ehPreta(m)) {
      const ant = pos.get(m - 1);
      if (ant) pos.set(m, { x: ant.x + ww - bw / 2, w: bw, preta: true });
    }
    return { pos, ww, bw };
  }
  function desenharTeclado(ctx, geo, lo, hi, y, h, marcas, opts = {}) {
    const cor = { branca: css('--key-white'), preta: css('--key-black'), borda: css('--key-edge') };
    for (let m = lo; m <= hi; m++) {
      const p = geo.pos.get(m); if (!p || p.preta) continue;
      const mk = marcas.get(m);
      ctx.fillStyle = mk ? mk.cor : cor.branca;
      ctx.fillRect(p.x + 0.5, y, p.w - 1, h);
      ctx.strokeStyle = cor.borda; ctx.lineWidth = 1;
      ctx.strokeRect(p.x + 0.5, y, p.w - 1, h);
      if (mk && mk.contorno) { ctx.strokeStyle = mk.contorno; ctx.lineWidth = 3; ctx.strokeRect(p.x + 2, y + 2, p.w - 4, h - 4); }
      const rot = (mk && mk.rotulo) || (m % 12 === 0 ? nomeMidi(m) : (opts.nomes ? (opts.tabela || NOMES)[m % 12] : ''));
      if (rot && p.w > 18) {
        ctx.fillStyle = mk && mk.textoCor ? mk.textoCor : '#5b5f6a';
        ctx.font = `600 ${Math.min(13, p.w * 0.36)}px ${css('--font-body')}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(rot, p.x + p.w / 2, y + h - 8);
        if (mk && mk.sub && p.w > 22) { ctx.font = `600 ${Math.min(11, p.w * 0.3)}px ${css('--font-body')}`; ctx.fillText(mk.sub, p.x + p.w / 2, y + h - 24); }
      }
      if (m === 60 && !mk) { ctx.fillStyle = '#9aa0ad'; ctx.beginPath(); ctx.arc(p.x + p.w / 2, y + h - 26, 2.5, 0, 7); ctx.fill(); }
    }
    for (let m = lo; m <= hi; m++) {
      const p = geo.pos.get(m); if (!p || !p.preta) continue;
      const mk = marcas.get(m);
      ctx.fillStyle = mk ? mk.cor : cor.preta;
      const bh = h * 0.62;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(p.x, y, p.w, bh, [0, 0, 3, 3]) : ctx.rect(p.x, y, p.w, bh); ctx.fill();
      if (mk && mk.contorno) { ctx.strokeStyle = mk.contorno; ctx.lineWidth = 3; ctx.strokeRect(p.x + 1.5, y + 1.5, p.w - 3, bh - 3); }
      const rot = (mk && mk.rotulo) || (opts.nomes ? (opts.tabela || NOMES)[m % 12] : '');
      if (rot && p.w > 14) {
        ctx.fillStyle = mk ? (mk.textoCor || '#fff') : '#c8ccd6';
        ctx.font = `600 ${Math.min(11, p.w * 0.4)}px ${css('--font-body')}`;
        ctx.textAlign = 'center';
        ctx.fillText(rot, p.x + p.w / 2, y + bh - 7);
        if (mk && mk.sub && p.w > 16) { ctx.font = `600 ${Math.min(9, p.w * 0.36)}px ${css('--font-body')}`; ctx.fillText(mk.sub, p.x + p.w / 2, y + bh - 20); }
      }
    }
  }
  function prepararCanvas(cv) {
    const r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }

  /* ------------------------------------------------------------ avaliação */
  function avaliar(aula, eventos, recs, pedais = []) {
    const n = eventos.length;
    const certos = eventos.filter(e => e.erros === 0).length;
    const erros = eventos.reduce((s, e) => s + e.erros, 0);
    const out = { acertos: Math.round(100 * certos / Math.max(1, n)), erros, eventos: n };
    // tempo
    const r = [];
    for (let i = 1; i < n; i++) {
      const db = eventos[i].t - eventos[i - 1].t;
      if (db <= 0 || db > 2.01 || eventos[i].erros > 0) continue;
      const dt = (eventos[i].onset - eventos[i - 1].onset) / 1000;
      if (dt > 0) r.push(dt / db);
    }
    if (r.length >= 3) {
      const med = r.reduce((a, b) => a + b, 0) / r.length;
      const dp = Math.sqrt(r.reduce((a, b) => a + (b - med) ** 2, 0) / r.length);
      out.regularidade = clamp(Math.round(100 - (dp / med) * 200), 0, 100);
      out.variacao = Math.round((dp / med) * 100);
      out.bpm = Math.round(60 / med);
      // linha do tempo: desvio de cada nota em relação ao andamento médio (1 = no tempo)
      out.linha = eventos.map((e, i) => {
        const nome = e.notas.map(n => rotuloNota(n)).join('+');
        if (i === 0 || e.onset == null || eventos[i - 1].onset == null) return { i, nome, dev: null, erros: e.erros };
        const db = e.t - eventos[i - 1].t;
        if (db <= 0 || db > 2.01) return { i, nome, dev: null, erros: e.erros, pausa: db > 2.01 };
        return { i, nome, dev: ((e.onset - eventos[i - 1].onset) / 1000 / db) / med, erros: e.erros };
      });
      const tarde = out.linha.filter(x => x.dev != null && x.dev > 1.35), cedo = out.linha.filter(x => x.dev != null && x.dev < 0.72);
      out.ondeTempo = { tarde: tarde.map(x => `${x.i + 1} (${x.nome})`), cedo: cedo.map(x => `${x.i + 1} (${x.nome})`) };
    }
    const porMao = { D: [], E: [] };
    recs.forEach(x => porMao[x.h].push(x));
    // legato
    if (aula.metricas.includes('legato')) {
      out.buracos = 0; out.embolou = 0; out.ondeBuracos = {}; out.ligaduras = 0;
      for (const h of ['D', 'E']) {
        const lista = porMao[h].sort((a, b) => a.t - b.t || a.m - b.m);
        for (let i = 0; i < lista.length - 1; i++) {
          const a = lista[i], b = lista[i + 1];
          if (a.a !== 'leg' || b.a !== 'leg' || Math.abs(a.t + a.d - b.t) > 0.05) continue;
          if (lista.filter(x => x.t === a.t).length > 1 || lista.filter(x => x.t === b.t).length > 1) continue;
          if (a.on == null || b.on == null) continue;
          const gap = a.off == null ? -Infinity : b.on - a.off;
          out.ligaduras++;
          // até 70 ms o ouvido ainda escuta ligado (o sensor da tecla solta antes do abafador cair); acima disso é buraco
          if (gap > 70) {
            out.buracos++;
            const k = `${h === 'D' ? 'MD' : 'ME'} ${a.f}→${b.f} (${a.n}→${b.n})`;
            out.ondeBuracos[k] = (out.ondeBuracos[k] || 0) + 1;
          } else if (gap < -160) out.embolou++;
        }
      }
      out.legato = out.ligaduras ? Math.round(100 * (1 - out.buracos / out.ligaduras)) : null;
    }
    // staccato
    if (aula.metricas.includes('staccato')) {
      let tot = 0, curtas = 0;
      for (const h of ['D', 'E']) {
        const lista = porMao[h].sort((a, b) => a.t - b.t);
        for (let i = 0; i < lista.length - 1; i++) {
          const a = lista[i], b = lista[i + 1];
          if (a.a !== 'stac' || a.on == null || a.off == null || b.on == null) continue;
          tot++;
          if ((a.off - a.on) / Math.max(1, b.on - a.on) <= 0.6) curtas++;
        }
      }
      if (tot) out.staccato = Math.round(100 * curtas / tot);
    }
    // força por dedo
    const forca = {};
    recs.forEach(x => { if (x.vel == null) return; const k = x.h + x.f; (forca[k] = forca[k] || []).push(x.vel); });
    out.forca = {};
    Object.entries(forca).forEach(([k, vs]) => { out.forca[k] = Math.round(vs.reduce((a, b) => a + b, 0) / vs.length); });
    // dinâmica: correlação entre o desenho pedido e a força tocada
    if (aula.metricas.includes('dinamica')) {
      const pares = recs.filter(x => x.vel != null);
      if (pares.length > 4) {
        const ex = pares.map(x => x.v), ac = pares.map(x => x.vel);
        const mx = ex.reduce((a, b) => a + b, 0) / ex.length, ma = ac.reduce((a, b) => a + b, 0) / ac.length;
        let num = 0, dx = 0, da = 0;
        for (let i = 0; i < ex.length; i++) { num += (ex[i] - mx) * (ac[i] - ma); dx += (ex[i] - mx) ** 2; da += (ac[i] - ma) ** 2; }
        out.dinamica = dx && da ? Math.max(0, Math.round(100 * num / Math.sqrt(dx * da))) : 0;
        out.linhaDin = pares.map((x, i) => ({ i, nome: rotuloNota(x), pedido: x.v, tocado: x.vel / 127, rot: dinamicaDe(x.v)[1] }));
      }
    }
    // equilíbrio: a mão direita (melodia) mais forte que a esquerda, em %
    if (aula.metricas.includes('equilibrio')) {
      const med = h => { const vs = recs.filter(x => x.h === h && x.vel != null).map(x => x.vel); return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null; };
      const d = med('D'), e = med('E');
      if (d != null && e != null && e > 0) out.equilibrio = Math.round(100 * (d - e) / e);
    }
    // pedal sincopado: depois de cada ataque novo (exceto o primeiro), o pedal sobe e desce dentro de 600 ms
    if (aula.metricas.includes('pedal') && pedais.length) {
      const ataques = eventos.filter(ev => ev.onset != null).map(ev => ev.onset).sort((a, b) => a - b).slice(1);
      let certas = 0;
      for (const t of ataques) {
        const sobe = pedais.find(pd => !pd.baixo && pd.ts >= t - 80 && pd.ts <= t + 600);
        const desce = sobe && pedais.find(pd => pd.baixo && pd.ts > sobe.ts && pd.ts <= t + 900);
        if (sobe && desce) certas++;
      }
      out.pedal = ataques.length ? Math.round(100 * certas / ataques.length) : null;
      out.pedalTrocas = pedais.filter(pd => !pd.baixo).length;
    } else if (aula.metricas.includes('pedal')) out.pedal = null;
    // rubato: a esquerda é o relógio; a direita é livre, mas as mãos se reencontram no primeiro tempo de cada compasso
    if (aula.metricas.includes('rubato')) {
      const esq = porMao.E.filter(x => x.on != null).sort((a, b) => a.t - b.t || a.m - b.m);
      const porT = new Map(); esq.forEach(x => { if (!porT.has(x.t)) porT.set(x.t, x.on); });
      const ts = [...porT.keys()].sort((a, b) => a - b);
      const re = [];
      for (let i = 1; i < ts.length; i++) { const db = ts[i] - ts[i - 1]; if (db <= 0 || db > 2.01) continue; const dt = (porT.get(ts[i]) - porT.get(ts[i - 1])) / 1000; if (dt > 0) re.push(dt / db); }
      if (re.length >= 3) {
        const med = re.reduce((a, b) => a + b, 0) / re.length;
        const dp = Math.sqrt(re.reduce((a, b) => a + (b - med) ** 2, 0) / re.length);
        out.regularidadeE = clamp(Math.round(100 - (dp / med) * 200), 0, 100);
        const comp = aula.compasso || 4; let enc = 0, tot = 0;
        for (const t of ts) {
          if (Math.abs(t / comp - Math.round(t / comp)) > 0.01) continue;
          const dir = porMao.D.filter(x => x.on != null && Math.abs(x.t - t) < 0.01);
          if (!dir.length) continue;
          tot++;
          const onD = Math.min(...dir.map(x => x.on));
          if (Math.abs(onD - porT.get(t)) / 1000 <= 0.35 * med) enc++;
        }
        out.reencontro = tot ? Math.round(100 * enc / tot) : null; out.reencontros = { enc, tot };
      }
    }
    // veredito
    const p = aula.passa || {};
    const faltas = [];
    if (p.acertos != null && out.acertos < p.acertos) faltas.push(`notas certas ${out.acertos}% (meta ${p.acertos}%)`);
    // trecho curto demais para medir o tempo (menos de 3 intervalos): não conta contra o aluno
    out.tempoMedido = out.regularidade != null;
    if (p.regularidade != null && out.tempoMedido && out.regularidade < p.regularidade) faltas.push(`regularidade ${out.regularidade}% (meta ${p.regularidade}%)`);
    if (p.bpm != null && out.tempoMedido && out.bpm < p.bpm) faltas.push(`tempo ♩ = ${out.bpm} (meta ♩ = ${p.bpm})`);
    if (p.regularidadeE != null && out.regularidadeE != null && out.regularidadeE < p.regularidadeE) faltas.push(`regularidade da esquerda ${out.regularidadeE}% (meta ${p.regularidadeE}%)`);
    if (p.reencontro != null && out.reencontro != null && out.reencontro < p.reencontro) faltas.push(`reencontro das mãos ${out.reencontro}% dos compassos (meta ${p.reencontro}%)`);
    if (p.legatoMin != null && out.legato != null && out.legato < p.legatoMin) faltas.push(`legato ${out.legato}% das ligaduras sem buraco (meta ${p.legatoMin}%)`);
    else if (p.legatoMin == null && p.buracosMax != null && (out.buracos ?? 0) > p.buracosMax) faltas.push(`legato com ${out.buracos} buracos (máximo ${p.buracosMax})`);
    if (p.dinamica != null && (out.dinamica ?? 0) < p.dinamica) faltas.push(`dinâmica ${out.dinamica ?? 0}% (meta ${p.dinamica}%)`);
    if (p.equilibrio != null && (out.equilibrio ?? -100) < p.equilibrio) faltas.push(`melodia ${out.equilibrio == null ? '—' : out.equilibrio + '%'} mais forte que o acompanhamento (meta ${p.equilibrio}%)`);
    if (p.pedal != null && out.pedal != null && out.pedal < p.pedal) faltas.push(`trocas de pedal certas ${out.pedal}% (meta ${p.pedal}%)`);
    out.faltas = faltas;
    out.passou = faltas.length === 0;
    return out;
  }

  function dicas(aula, r, errosLista) {
    const d = [];
    if (r.acertos < 95 && errosLista.length) {
      const cont = {};
      errosLista.forEach(e => { const k = `esperava ${e.esperado}, tocou ${e.tocou}`; cont[k] = (cont[k] || 0) + 1; });
      const top = Object.entries(cont).sort((a, b) => b[1] - a[1])[0];
      d.push(`O erro mais comum: ${top[0]}${top[1] > 1 ? ` (${top[1]} vezes)` : ''}. Toque só esse trecho bem devagar, olhando o dedo antes de tocar.`);
    }
    if (r.regularidade != null && aula.passa && aula.passa.regularidade && r.regularidade < aula.passa.regularidade) {
      const o = r.ondeTempo || { tarde: [], cedo: [] };
      const onde = [o.tarde.length ? `vieram atrasadas as notas ${o.tarde.slice(0, 4).join(', ')}${o.tarde.length > 4 ? '…' : ''}` : '', o.cedo.length ? `vieram cedo demais as notas ${o.cedo.slice(0, 4).join(', ')}${o.cedo.length > 4 ? '…' : ''}` : ''].filter(Boolean).join('; ');
      d.push(`O tempo variou em média ${r.variacao}% de uma nota para outra${onde ? ': ' + onde : ''}. Veja a linha do tempo abaixo. Ligue o metrônomo, toque mais devagar e, onde atrasou, é quase sempre a mão procurando a tecla: olhe a próxima tecla antes de soltar a anterior.`);
    }
    if (r.bpm != null && aula.passa && aula.passa.bpm && r.bpm < aula.passa.bpm) {
      d.push(`Você tocou a ♩ = ${r.bpm}. Mantenha a regularidade e suba aos poucos até ♩ = ${aula.passa.bpm}; velocidade sem regularidade não conta.`);
    }
    if (r.regularidadeE != null && aula.passa && aula.passa.regularidadeE && r.regularidadeE < aula.passa.regularidadeE) d.push(`A esquerda oscilou (${r.regularidadeE}%). No rubato ela é o maestro: toque a esquerda sozinha com o metrônomo até ficar igual, depois junte a direita.`);
    if (r.reencontro != null && aula.passa && aula.passa.reencontro && r.reencontro < aula.passa.reencontro) d.push(`As mãos se reencontraram em só ${r.reencontro}% dos compassos. Cada atraso da direita precisa ser pago antes do próximo baixo: demore na nota longa, corra nas curtas e chegue junto no primeiro tempo.`);
    if (r.buracos) {
      const top = Object.entries(r.ondeBuracos).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${k}${v > 1 ? ` ×${v}` : ''}`).join('; ');
      d.push(`O legato quebrou em: ${top}. Toque só esse par de notas, segurando a primeira até a segunda afundar.`);
    }
    if (r.embolou) d.push(`Em ${r.embolou} passagens as duas notas ficaram soando juntas demais. Solte a anterior assim que a próxima soar.`);
    if (r.staccato != null && r.staccato < 70) d.push(`Só ${r.staccato}% das notas em staccato ficaram curtas. Deixe o pulso subir logo depois de cada nota.`);
    const f = r.forca || {};
    for (const h of ['D', 'E']) {
      const vs = [1, 2, 3, 4, 5].map(k => f[h + k]).filter(v => v != null);
      if (vs.length >= 4) {
        const med = vs.reduce((a, b) => a + b, 0) / vs.length;
        const fraco = [1, 2, 3, 4, 5].filter(k => f[h + k] != null).sort((a, b) => f[h + a] - f[h + b])[0];
        if (f[h + fraco] < med * 0.8) d.push(`Na ${h === 'D' ? 'mão direita' : 'mão esquerda'}, o dedo ${fraco} saiu ${Math.round(100 - 100 * f[h + fraco] / med)}% mais fraco que a média. Use mais peso do braço nele, sem apertar.`);
      }
    }
    if (r.dinamica != null && aula.passa && aula.passa.dinamica && r.dinamica < aula.passa.dinamica) {
      d.push(`A força das notas acompanhou pouco o desenho pedido (${r.dinamica}%). Exagere: o fraco bem fraco, o forte com o peso do braço.`);
    }
    if (r.equilibrio != null && aula.passa && aula.passa.equilibrio != null && r.equilibrio < aula.passa.equilibrio) {
      d.push(r.equilibrio < 0 ? 'A esquerda ficou mais forte que a direita. Toque a esquerda com o braço pousado, quase sem cair, e a melodia com peso.' : `A melodia ficou só ${r.equilibrio}% mais forte que o acompanhamento. Exagere a diferença: a esquerda sussurra, a direita canta.`);
    }
    if (r.pedal != null && aula.passa && aula.passa.pedal != null && r.pedal < aula.passa.pedal) {
      d.push(`Só ${r.pedal}% das trocas de pedal vieram logo depois do acorde novo. Mãos descem, pé sobe, pé desce: conte “um, e” em cada acorde.`);
    }
    if (aula.metricas.includes('pedal') && r.pedal == null) d.push('Não recebi o pedal pelo cabo: o site não conseguiu avaliar as trocas. Se o seu piano tem pedal, confira se ele envia MIDI (controle 64).');
    if (r.tempoMedido === false && r.eventos <= 3) d.push('Trecho curto demais para medir o tempo (menos de três notas seguidas): a regularidade não entrou no veredito.');
    if (!d.length) d.push(r.passou ? 'Tudo dentro da meta. Na próxima, tente o mesmo com os olhos fechados nas últimas repetições.' : 'Continue praticando: os números vão subir.');
    return d;
  }


  /* ------------------------------------------------------------ mãos desenhadas (dedos 1 a 5) */
  // Mão vista de cima, palma para baixo como no piano: na direita o polegar fica à esquerda, na esquerda, à direita.
  // [dedo, x da base, y da base, x da ponta, y da ponta, espessura]
  const DEDOS_GEO = [[1, 72, 152, 28, 116, 27], [2, 84, 124, 80, 54, 24], [3, 112, 122, 112, 40, 25], [4, 140, 124, 144, 50, 24], [5, 166, 132, 178, 76, 22]];
  function maoSVG(h) {
    const X = x => (h === 'D' ? x : 220 - x);
    const linha = (cls, d, extra = 0) => `<line class="${cls}" x1="${X(d[1])}" y1="${d[2]}" x2="${X(d[3])}" y2="${d[4]}" stroke-width="${d[5] + extra}"/>`;
    return `<svg viewBox="0 0 220 214" class="mao mao-${h}" role="img" aria-label="${h === 'D' ? 'Mão direita' : 'Mão esquerda'}: polegar é o dedo 1, mindinho é o dedo 5">
      ${DEDOS_GEO.map(d => linha('contorno', d, 3)).join('')}
      <rect class="palma" x="${h === 'D' ? 60 : 220 - 60 - 126}" y="112" width="126" height="84" rx="34"/>
      ${DEDOS_GEO.map(d => `<g class="dedo" data-dedo="${h}${d[0]}">${linha('forma', d)}
        <circle class="ponta" cx="${X(d[3])}" cy="${d[4]}" r="11.5"/>
        <text class="num" x="${X(d[3])}" y="${d[4] + 4.6}">${d[0]}</text>
        <text class="nota" x="${X(d[3])}" y="${d[4] - 19}"></text></g>`).join('')}
      <text class="nome-mao" x="${X(124)}" y="${160}">${h === 'D' ? 'direita' : 'esquerda'}</text>
    </svg>`;
  }

  /* ------------------------------------------------------------ player */
  class Player {
    constructor(raiz, aula) {
      this.raiz = raiz; this.aula = aula;
      this.bpm = aula.bpm; this.compasso = aula.compasso || 4;
      this.modo = 'ouvir'; this.maos = 'todas';
      this.tocando = false; this.batida = 0;
      this.secoes = aula.secoes || [];
      this.cv = $('canvas', raiz);
      this.flash = new Map();
      this.destaque = null; this.limite = null; this.semContagem = false; this.aoFimTrecho = null;
      this.nomePorTecla = new Map(aula.notas.map(n => [n.m, rotuloNota(n)]));
      this.assinaturaMaos = '';
      this.prepararNotas();
      this.batida = this.inicio - 0.4;
      this.ouvinte = (tipo, m, v, ts) => this.midi(tipo, m, v, ts);
      Midi.ouvintes.add(this.ouvinte);
      this.ro = new ResizeObserver(() => this.desenhar());
      this.ro.observe(this.cv);
      this.ligarToque();
      this.loop = this.loop.bind(this);
      this.atualizarStatus();
    }
    destruir() {
      this.parar(); document.body.classList.remove('foco'); Midi.ouvintes.delete(this.ouvinte); this.ro.disconnect();
      Player.metro && Player.metro.parar();
    }
    get ativas() { return this.aula.notas.filter(n => this.maos === 'todas' || n.h === this.maos); }
    // nas leituras à primeira vista o teclado animado fica escondido: o metrônomo é a única referência de pulso, então vem ligado
    get metronomoLigado() { return this.aula.leitura ? estado.prefs.metronomoLeitura !== false : !!estado.prefs.metronomo; }
    ligarMetronomo() {
      if (!this.metronomoLigado || !Som.ctx) { Player.metro && Player.metro.parar(); return; }
      // começa já na contagem (um compasso antes), com o tempo forte na barra de compasso
      Player.metronomoLivre(this.bpm * this.fator, this.compasso, Som.ctx.currentTime + Math.max(0.05, this.tempoDe(this.batida) - agoraS()));
    }
    prepararNotas() {
      const ativas = this.ativas.length ? this.ativas : this.aula.notas;
      this.inicio = Math.min(...ativas.map(n => n.t));
      this.fim = Math.max(...ativas.map(n => n.t + n.d));
      // o teclado abrange só a mão escolhida: numa mão só, as teclas ficam maiores
      [this.lo, this.hi] = faixa(ativas);
      // janela de queda: aulas com muitas notas curtas (semicolcheias) descem mais devagar na tela, para as notas não se empilharem
      const ds = ativas.map(n => n.d).sort((a, b) => a - b), q = ds[Math.floor(ds.length * 0.25)] || 1;
      this.qMin = q; // a janela de queda é calculada no desenho, pela altura do palco, para a nota curta mais comum caber a letra
      const grupos = new Map();
      for (const n of ativas) {
        const k = n.t.toFixed(3);
        if (!grupos.has(k)) grupos.set(k, { t: n.t, notas: [] });
        grupos.get(k).notas.push(n);
      }
      this.eventos = [...grupos.values()].sort((a, b) => a.t - b.t).map(g => ({
        t: g.t, notas: g.notas, pendentes: new Set(g.notas.map(n => n.m)), feitos: new Set(), onset: null, erros: 0, ok: false
      }));
      this.recs = [];
      this.pedais = [];
      this.tempos = [];
      this.bons = 0; this.ultimoAviso = 0;
      this.errosLista = [];
      this.idx = 0;
      this.abertos = new Map();
      this.acertosSeguidos = 0; this.elogio = null;
      this.terminou = false;
      this.parcial = false;
    }
    // ---- controle
    definirModo(m) { this.parar(); this.modo = m; this.reiniciar(); }
    definirMaos(h) { this.parar(); this.maos = h; this.prepararNotas(); this.batida = this.inicio - 0.4; this.desenhar(); this.atualizarStatus(); }
    get fator() { return estado.prefs[this.aula.chaveTempo || 'tempo'] ?? 1; }
    get bps() { return this.bpm * this.fator / 60; }
    reiniciar() { this.parar(); this.prepararNotas(); this.batida = this.inicio - 0.4; this.resultado = null; this.desenhar(); this.atualizarStatus(); this.atualizarTransporte(); const m = $('#tr-msg', this.raiz); if (m) { m.innerHTML = 'O treinador avisa na hora: tecla errada, nota atrasada ou apressada.'; m.dataset.tipo = ''; } const b = $('#tr-barras', this.raiz); if (b) b.innerHTML = ''; }
    irPara(t) {
      const tocava = this.tocando; this.parar(); this.prepararNotas();
      if (this.modo === 'praticar') {
        this.eventos = this.eventos.filter(e => e.t >= t - 0.001);
        this.inicio = t; this.parcial = t > Math.min(...this.ativas.map(n => n.t)) + 0.001;
      }
      this.batida = t - 0.4; this.resultado = null;
      this.desenhar(); this.atualizarStatus(); this.atualizarProgresso();
      if (tocava) this.tocar();
    }
    aplicarFoco() {
      const ligado = estado.prefs.foco !== false && this.tocando && this.modo === 'praticar' && !this.aoFimTrecho;
      const mudou = document.body.classList.contains('foco') !== ligado;
      document.body.classList.toggle('foco', ligado);
      if (ligado && mudou) setTimeout(() => rolar($('.palco', this.raiz) || this.raiz, 'start'), 60);
    }
    tocar() {
      const ctx = Som.iniciar(); if (!ctx) return;
      // o piano gravado ainda está chegando: espera um pouco (no máximo 2,5 s) para a peça não começar com o som sintetizado
      if (!Som.temPiano && Som.podeCarregar && (Som.carregando || Som.prebuscando) && !this.aguardandoPiano) {
        this.aguardandoPiano = true;
        Som.pronto(2500).then(() => { this.aguardandoPiano = false; if (!this.tocando && this.raiz.isConnected) this.tocar(); });
        return;
      }
      this.aguardandoPiano = false;
      if (this.modo === 'praticar' && (this.terminou || this.idx >= this.eventos.length)) this.reiniciar();
      if (this.modo === 'ouvir' && this.batida >= this.fim - 0.01) this.reiniciar();
      this.terminou = false;
      this.tocando = true;
      if (!this.semContagem) this.destaque = null;
      if (!this.semContagem && this.batida <= this.inicio) this.batida = this.inicio - this.compasso; // um compasso de contagem
      this.ancora = { b: this.batida, t: agoraS() + 0.08 };
      this.agendadoAte = this.batida;
      this.ultimoQuadro = performance.now();
      if (this.modo === 'praticar') {
        if (!this.sessaoInicio) this.sessaoInicio = Date.now();
        this.ligarMetronomo();
      }
      this.atualizarTransporte();
      this.aplicarFoco();
      requestAnimationFrame(this.loop);
    }
    atualizarMaos(dedos, proxima) {
      const ass = (proxima ? 'p' : '') + dedos.map(d => d.h + d.f + ':' + d.m).sort().join(',');
      if (ass === this.assinaturaMaos) return;
      this.assinaturaMaos = ass;
      const painel = $('.maos', this.raiz); if (!painel) return;
      const porDedo = new Map(dedos.map(d => [d.h + d.f, d]));
      $$('.dedo', painel).forEach(g => {
        const d = porDedo.get(g.dataset.dedo);
        g.classList.toggle('ativo', !!d);
        $('.nota', g).textContent = d ? (this.nomePorTecla.get(d.m) || NOMES[d.m % 12]) : '';
      });
      const ordenados = dedos.slice().sort((a, b) => (a.h === b.h ? a.f - b.f : a.h === 'E' ? -1 : 1));
      const txt = ordenados.length > 5 ? 'Posição: cada dedo com a sua tecla'
        : ordenados.map(d => `${d.h === 'D' ? 'Direita' : 'Esquerda'}, dedo ${d.f}: ${this.nomePorTecla.get(d.m) || NOMES[d.m % 12]}`).join(' · ');
      $('.legenda-mao', painel).textContent = ordenados.length ? (proxima ? 'Primeira nota — ' : '') + txt : '';
    }
    mostrarTeclas(lista) {
      this.destaque = lista && lista.length ? new Map(lista.map(([m, f, h]) => [m, { f, h }])) : null;
      if (!this.tocando) this.desenhar();
    }
    tocarTrecho(t0, t1) {
      return new Promise(res => {
        this.parar();
        if (this.modo !== 'ouvir') { this.modo = 'ouvir'; this.prepararNotas(); $$('[data-modo]', this.raiz).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.modo === 'ouvir'))); }
        this.limite = t1; this.semContagem = true; this.aoFimTrecho = res;
        this.batida = t0 - 1; // um tempo de queda antes da primeira nota
        this.tocar(); this.atualizarStatus();
      });
    }
    interromperTrecho() { if (this.aoFimTrecho) this.parar(); }
    fimTrecho() {
      const r = this.aoFimTrecho; this.aoFimTrecho = null; this.limite = null; this.semContagem = false;
      if (r) r();
    }
    parar() {
      if (this.aoFimTrecho) { this.tocando = false; this.atualizarTransporte(); this.fimTrecho(); return; }
      if (!this.tocando) return;
      this.tocando = false;
      Player.metro && Player.metro.parar();
      if (this.modo === 'praticar' && this.sessaoInicio && !this.terminou) this.registrarParcial();
      this.atualizarTransporte();
      this.aplicarFoco();
    }
    batidaEm(t) { return this.ancora.b + (t - this.ancora.t) * this.bps; }
    tempoDe(b) { return this.ancora.t + (b - this.ancora.b) / this.bps; }
    reancorar() { if (this.tocando) { this.ancora = { b: this.batida, t: agoraS() }; this.agendadoAte = this.batida; } }
    paraAudio(t) { return Som.ctx.currentTime + Math.max(0, t - agoraS()); }
    loop(agora) {
      if (!this.tocando) return;
      const ctx = Som.ctx;
      if (this.modo === 'ouvir') {
        const t0 = agoraS();
        this.batida = this.batidaEm(t0);
        const horizonte = this.batidaEm(t0 + 0.15);
        for (const n of this.aula.notas) {
          if (n.t >= this.agendadoAte && n.t < horizonte) {
            if (this.maos !== 'todas' && n.h !== this.maos) continue;
            if (this.limite != null && n.t >= this.limite - 1e-6) continue;
            Som.nota(n.m, this.paraAudio(this.tempoDe(n.t)), n.d / this.bps * (n.a === 'stac' ? 0.9 : 0.98), n.v);
          }
        }
        this.cliques(horizonte, estado.prefs.metronomo);
        this.agendadoAte = horizonte;
        if (this.limite != null && this.batida > this.limite + 0.4) {
          this.tocando = false; this.atualizarTransporte(); this.desenhar(); this.fimTrecho(); return;
        }
        if (this.batida > this.fim + 0.6) {
          if (estado.prefs.repetir) { this.tocando = false; this.batida = this.inicio; this.tocar(); return; }
          this.tocando = false; this.batida = this.fim; this.atualizarTransporte();
        }
      } else {
        const dt = Math.min(0.1, (agora - this.ultimoQuadro) / 1000);
        this.ultimoQuadro = agora;
        if (this.batida < this.inicio) {
          const t0 = agoraS();
          this.batida = this.batidaEm(t0);
          const horizonte = this.batidaEm(t0 + 0.15);
          this.cliques(Math.min(horizonte, this.inicio - 0.001), false);
          this.agendadoAte = horizonte;
        } else {
          const ev = this.eventos[this.idx];
          let nova = this.batida + dt * this.bps;
          if (ev && nova >= ev.t) nova = ev.t;
          this.batida = nova;
        }
        if (this.idx >= this.eventos.length && !this.terminou) {
          this.terminou = true;
          setTimeout(() => this.finalizar(), 700);
        }
      }
      this.desenhar();
      this.atualizarProgresso();
      if (this.tocando) requestAnimationFrame(this.loop);
    }
    cliques(horizonte, sempre) {
      if (this.semContagem) return;
      const ini = Math.ceil(this.agendadoAte - 1e-6);
      for (let k = ini; k < horizonte; k++) {
        const contagem = k < this.inicio;
        if (!sempre && !contagem) continue;
        if (k < this.inicio - this.compasso - 0.01) continue;
        const forte = (((k - this.inicio) % this.compasso) + this.compasso) % this.compasso === 0;
        Som.clique(this.paraAudio(this.tempoDe(k)), forte);
      }
    }
    static metronomoLivre(bpm, compasso, inicioCtx) {
      Player.metro && Player.metro.parar();
      const ctx = Som.ctx; let prox = inicioCtx ?? ctx.currentTime + 0.1, k = 0, vivo = true;
      const timer = setInterval(() => {
        if (!vivo) return;
        while (prox < ctx.currentTime + 0.2) { Som.clique(prox, k % compasso === 0); prox += 60 / bpm; k++; }
      }, 50);
      Player.metro = { parar() { vivo = false; clearInterval(timer); Player.metro = null; } };
    }
    // ---- entrada
    midi(tipo, m, v, ts) {
      if (tipo === 'pedal') { if (this.modo === 'praticar' && this.tocando && !this.terminou) this.pedais.push({ ts, baixo: v >= 64 }); return; }
      if (tipo === 'on') this.flash.set(m, { ate: performance.now() + 350, cor: null });
      if (this.modo !== 'praticar' || !this.tocando || this.terminou) { if (!this.tocando) this.desenhar(); return; }
      if (tipo === 'on') {
        const ev = this.eventos[this.idx];
        if (!ev) return;
        if (ev.pendentes.has(m)) {
          ev.pendentes.delete(m); ev.feitos.add(m);
          if (ev.onset == null) ev.onset = ts;
          const n = ev.notas.find(x => x.m === m);
          const rec = { ...n, on: ts, off: null, vel: v };
          this.recs.push(rec); this.abertos.set(m, rec);
          if (temDinamica(this.aula)) this.avaliarForca(n, v);
          this.flash.set(m, { ate: performance.now() + 350, cor: css('--ok') });
          if (!ev.pendentes.size) {
            ev.ok = true; this.avaliarTempo(ev, this.eventos[this.idx - 1]); this.idx++;
            if (ev.erros === 0 && ++this.acertosSeguidos % 10 === 0) this.elogio = { texto: ELOGIOS[(this.acertosSeguidos / 10 - 1) % ELOGIOS.length], n: this.acertosSeguidos, desde: performance.now() };
            this.atualizarStatus();
          }
        } else if (ev.feitos.has(m)) {
          /* repetiu nota do mesmo acorde: ignora */
        } else {
          ev.erros++;
          this.acertosSeguidos = 0;
          const esperadas = ev.notas.filter(x => ev.pendentes.has(x.m));
          this.errosLista.push({ esperado: esperadas.map(x => x.n).join(' + '), tocou: NOMES[m % 12] });
          this.flash.set(m, { ate: performance.now() + 450, cor: css('--bad') });
          this.avisar('errada', { esperadas, tocou: m });
        }
      } else if (tipo === 'off') {
        const rec = this.abertos.get(m);
        if (rec) { rec.off = ts; this.abertos.delete(m); }
      }
    }
    // ---- treinador em tempo real
    avaliarTempo(ev, prev) {
      if (!prev || prev.onset == null || ev.onset == null) return;
      if (this.aula.metricas.includes('rubato') && ev.notas.every(n => n.h === 'D')) { this.desenharTreinador(); return; }
      const db = ev.t - prev.t;
      if (db <= 0 || db > 2.01 || ev.erros > 0) { this.desenharTreinador(); return; }
      const ratio = ((ev.onset - prev.onset) / 1000) / db; // segundos por tempo
      const ant = this.tempos.slice(-6);
      const ref = ant.length >= 2 ? ant.slice().sort((a, b) => a - b)[Math.floor(ant.length / 2)] : 60 / (this.bpm * this.fator);
      const dev = ratio / ref;
      ev.dev = dev;
      this.tempos.push(ratio);
      if (dev > 1.35) { this.bons = 0; this.avisar('atrasou', { ev }); }
      else if (dev < 0.72) { this.bons = 0; this.avisar('apressou', { ev }); }
      else { this.bons++; if (this.bons === 8) this.avisar('bem', {}); }
      this.desenharTreinador(dev);
    }
    avaliarForca(n, vel) {
      // compara com o pedido: a nota pede forte e saiu fraca (ou o contrário)
      const alvo = n.v, tocado = vel / 127;
      const d = dinamicaDe(alvo);
      if (alvo >= 0.7 && tocado < alvo - 0.25) this.avisar('forte', { d });
      else if (alvo <= 0.45 && tocado > alvo + 0.25) this.avisar('suave', { d });
    }
    avisar(tipo, info) {
      const el = $('#tr-msg', this.raiz); if (!el) return;
      let txt = '', ids = [];
      if (tipo === 'errada') {
        const alvo = info.esperadas[0];
        const dist = alvo ? info.tocou - alvo.m : 0;
        const dica = !alvo ? '' : dist === 0 ? '' : Math.abs(dist) === 1 ? (dist > 0 ? ' Era a tecla logo à esquerda.' : ' Era a tecla logo à direita.') : Math.abs(dist) === 12 ? ' Era a mesma nota, na outra oitava.' : dist > 0 ? ' Era mais para a esquerda.' : ' Era mais para a direita.';
        txt = `<b>Tecla errada.</b> Era <b>${esc(info.esperadas.map(x => rotuloNota(x)).join(' + '))}</b>${alvo && alvo.f ? ` com o dedo ${alvo.f}` : ''}; você tocou ${esc(NOMES[info.tocou % 12])}.${dica}`;
        ids = ['coach-errada'];
        const slug = alvo && C.notasSlug ? C.notasSlug[alvo.n] : null;
        if (slug) ids.push('coach-era-' + slug);
        if (alvo && Math.abs(dist) === 1) ids.push(dist > 0 ? 'coach-abaixo' : 'coach-acima');
        if (alvo && alvo.f) this.mostrarDedo = alvo;
      } else if (tipo === 'atrasou') { txt = '<b>Atrasou.</b> Essa nota veio tarde: mantenha o pulso, sem parar para procurar a tecla.'; ids = ['coach-atrasou']; }
      else if (tipo === 'apressou') { txt = '<b>Apressou.</b> Essa nota veio cedo: espere o tempo inteiro da anterior.'; ids = ['coach-apressou']; }
      else if (tipo === 'bem') { txt = '<b>Muito bem.</b> Oito notas seguidas no tempo.'; ids = ['coach-bem']; }
      else if (tipo === 'forte') { txt = `<b>Mais forte.</b> Essa nota pede <i>${info.d[1]}</i> (${info.d[2]}): mais peso do braço, sem apertar.`; ids = ['coach-forte']; }
      else if (tipo === 'suave') { txt = `<b>Mais suave.</b> Essa nota pede <i>${info.d[1]}</i> (${info.d[2]}): o dedo quase só pousa na tecla.`; ids = ['coach-suave']; }
      el.innerHTML = txt; el.dataset.tipo = tipo;
      el.classList.remove('pisca'); void el.offsetWidth; el.classList.add('pisca');
      // voz: no máximo um aviso a cada 2,5 s
      const agora = performance.now();
      const outraVoz = Guia.ativo || !!Guia.atual || (Narr.audio && !Narr.audio.paused);
      if (estado.prefs.treinadorVoz !== false && !outraVoz && agora - this.ultimoAviso > 2500 && ids.length) {
        this.ultimoAviso = agora;
        (async () => { for (const id of ids) { Guia.cancelado = false; Guia.pularPasso = false; await Guia.falar(id, (C.coach || {})[id.replace('coach-', '')] || ''); } })();
      }
    }
    desenharTreinador(dev) {
      const el = $('#tr-barras', this.raiz); if (!el) return;
      const devs = this.eventos.slice(0, this.idx + 1).filter(e => e.dev != null).slice(-14).map(e => e.dev);
      el.innerHTML = devs.map(d => { const h = Math.max(6, Math.min(40, 20 + 20 * Math.log2(d))); const cls = d > 1.35 ? 'tarde' : d < 0.72 ? 'cedo' : 'ok'; return `<i class="${cls}" style="height:${h}px" title="${d > 1 ? '+' : ''}${Math.round((d - 1) * 100)}%"></i>`; }).join('');
    }
    ligarToque() {
      const notaEm = ev => {
        const r = this.cv.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        const kh = Math.min(120, r.height * 0.24), ky = r.height - kh;
        if (y < ky) return null;
        const geo = geometria(this.lo, this.hi, r.width);
        let achou = null;
        for (const [m, p] of geo.pos) if (p.preta && x >= p.x && x <= p.x + p.w && y <= ky + kh * 0.62) achou = m;
        if (achou == null) for (const [m, p] of geo.pos) if (!p.preta && x >= p.x && x < p.x + p.w) achou = m;
        return achou;
      };
      const ativos = new Map();
      this.cv.addEventListener('pointerdown', ev => {
        const m = notaEm(ev); if (m == null) return;
        ev.preventDefault();
        Som.iniciar(); this.toqueTela = true;
        Som.nota(m, Som.ctx.currentTime, 0.5, 0.65);
        ativos.set(ev.pointerId, m);
        this.midi('on', m, 80, performance.now());
      });
      const soltar = ev => { const m = ativos.get(ev.pointerId); if (m == null) return; ativos.delete(ev.pointerId); this.midi('off', m, 0, performance.now()); };
      this.cv.addEventListener('pointerup', soltar);
      this.cv.addEventListener('pointercancel', soltar);
      this.cv.addEventListener('pointerleave', soltar);
    }
    // ---- resultado
    finalizar() {
      this.tocando = false;
      this.aplicarFoco();
      Player.metro && Player.metro.parar();
      const fimTs = performance.now();
      this.recs.forEach(r => { if (r.off == null) r.off = fimTs; });
      const r = avaliar(this.aula, this.eventos, this.recs, this.pedais);
      const minutos = Math.max(0.2, (Date.now() - this.sessaoInicio) / 60000);
      this.sessaoInicio = null;
      const sessao = { quando: new Date().toISOString(), dia: hojeStr(), aula: this.aula.id, minutos: +minutos.toFixed(1), maos: this.maos, tempo: Math.round(this.bpm * this.fator), completa: true, r };
      registrarSessao(sessao);
      r.parcial = this.parcial;
      if (r.passou && this.maos === 'todas' && !this.parcial) {
        estado.status[this.aula.id] = { concluida: hojeStr() }; salvar();
      }
      this.resultado = { r, dicas: dicas(this.aula, r, this.errosLista) };
      this.atualizarTransporte(); this.atualizarStatus();
      this.raiz.dispatchEvent(new CustomEvent('resultado', { detail: this.resultado }));
    }
    registrarParcial() {
      const minutos = (Date.now() - this.sessaoInicio) / 60000;
      this.sessaoInicio = null;
      if (minutos < 0.3) return;
      registrarSessao({ quando: new Date().toISOString(), dia: hojeStr(), aula: this.aula.id, minutos: +minutos.toFixed(1), maos: this.maos, tempo: Math.round(this.bpm * this.fator), completa: false });
    }
    // ---- interface
    atualizarStatus(msg) {
      const st = $('.status', this.raiz); if (!st) return;
      if (msg) { st.textContent = msg; return; }
      if (this.aoFimTrecho) { st.innerHTML = 'Demonstração: observe as teclas e os dedos.'; return; }
      if (this.modo === 'ouvir') { st.innerHTML = this.aula.notas.some(n => n.f) ? 'Modo <b>Ouvir</b>: o site toca o exercício. Observe os dedos e cante junto.' : 'Modo <b>Ouvir</b>: o site toca o trecho. Observe as teclas e cante a melodia junto.'; return; }
      if (this.terminou && this.resultado) { st.innerHTML = this.resultado.r.passou ? '<b>Passou.</b> Veja o relatório abaixo.' : 'Exercício terminado. Veja o relatório abaixo.'; return; }
      const ev = this.eventos[this.idx];
      if (!ev) { st.textContent = ''; return; }
      const alvo = this.aula.leitura ? '<b>a nota marcada na partitura</b>' : ev.notas.map(n => `<b>${esc(rotuloNota(n))}</b> (${n.h === 'D' ? 'MD' : 'ME'}${n.f ? ' ' + n.f : ''})`).join(' + ')
        + (temDinamica(this.aula) ? ` · <b style="font-style:italic">${dinamicaDe(ev.notas[0].v)[1]}</b> ${dinamicaDe(ev.notas[0].v)[2]}` : '');
      const conectado = Midi.estado === 'conectado';
      st.innerHTML = (this.tocando ? 'Esperando: ' : 'Primeira nota: ') + alvo + (conectado ? '' : ' · <span class="suave">sem piano conectado: toque nas teclas da tela</span>')
        + '<br><span class="suave">No modo Praticar o site não toca as notas: o som vem do seu piano. Para ouvir a música, use Ouvir.</span>';
    }
    atualizarTransporte() {
      const b = $('[data-acao="tocar"]', this.raiz); if (!b) return;
      b.innerHTML = this.tocando ? `${ICONE_PAUSA.replace('aria-hidden', 'class="ico" aria-hidden')} Pausar` : `${ICONE_PLAY.replace('aria-hidden', 'class="ico" aria-hidden')} ${this.modo === 'praticar' ? 'Começar' : 'Tocar'}`;
      this.atualizarProgresso();
    }
    atualizarProgresso() {
      const p = $('.barra-prog div', this.raiz); if (!p) return;
      const frac = this.modo === 'praticar' && this.eventos.length ? this.idx / this.eventos.length : (this.batida - this.inicio) / Math.max(0.01, this.fim - this.inicio);
      p.style.width = (clamp(frac, 0, 1) * 100).toFixed(1) + '%';
    }
    desenhar() {
      const { ctx, w, h } = prepararCanvas(this.cv);
      const kh = Math.min(120, h * 0.24), ky = h - kh;
      const janela = clamp((ky - 8) * (this.qMin || 1) / 26, 2.5, 5), ppb = (ky - 8) / janela;
      const geo = geometria(this.lo, this.hi, w);
      const corD = css('--rh'), corE = css('--lh'), linha = css('--stage-line'), textoPalco = css('--stage-text');
      const bemois = this.aula.notas.some(n => /♭/.test(n.n || ''));
      const letras = estado.prefs.letras !== false ? (bemois ? LETRAS_BEMOL : LETRAS) : null;
      ctx.fillStyle = css('--stage'); ctx.fillRect(0, 0, w, h);
      // colunas das teclas pretas, bem discretas
      ctx.fillStyle = 'rgba(255,255,255,0.025)';
      for (const [, p] of geo.pos) if (p.preta) ctx.fillRect(p.x, 0, p.w, ky);
      // linhas de tempo
      const b0 = this.batida;
      for (let k = Math.ceil(b0 - 1); k < b0 + janela + 1; k++) {
        const y = ky - (k - b0) * ppb;
        if (y < 0 || y > ky) continue;
        const rel = k - this.inicio;
        const forte = ((rel % this.compasso) + this.compasso) % this.compasso === 0;
        ctx.strokeStyle = linha; ctx.lineWidth = forte ? 1.5 : 0.75; ctx.globalAlpha = forte ? 1 : 0.6;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // notas caindo: pílulas com o nome da nota em cima e o dedo num círculo branco embaixo
      const marcas = new Map();
      const evAtual = this.modo === 'praticar' ? this.eventos[this.idx] : null;
      const certas = new Set(), comErro = new Set();
      if (this.modo === 'praticar') this.eventos.slice(0, this.idx).forEach(e => e.notas.forEach(n => (e.erros ? comErro : certas).add(n)));
      const din = temDinamica(this.aula);
      const fMono = css('--font-mono'), fCorpo = css('--font-body');
      const caixa = (x, y, w2, h2, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w2, h2, Math.max(0, r)); else ctx.rect(x, y, w2, h2); };
      const brilhos = [];
      for (const n of this.aula.notas) {
        const yb = ky - (n.t - b0) * ppb, yt = yb - n.d * ppb;
        if (yb < 0 || yt > ky) continue;
        const p = geo.pos.get(n.m); if (!p) continue;
        const fora = this.maos !== 'todas' && n.h !== this.maos;
        const corMao = n.h === 'D' ? corD : corE;
        const acertou = certas.has(n), errou = comErro.has(n);
        const cor = acertou ? VERDE_PALCO : corMao;
        const pad = p.preta ? 1.5 : Math.max(2, p.w * 0.09);
        const x = p.x + pad, ww = p.w - pad * 2;
        // o bloco nunca fica mais baixo que ALT_MIN: o nome da nota tem de caber dentro (as notas curtas se sobrepõem um pouco)
        const ALT_MIN = 30; // nome em cima e dedo embaixo, mesmo na nota mais curta
        let topo = Math.max(yt, -12); const base = Math.min(yb, ky) - 2;
        if (base - topo < 1) continue;
        if (base - topo < ALT_MIN && yt > -12) topo = base - ALT_MIN;
        const alt = base - topo, raio = Math.min(ww / 2, 10, alt / 2);
        const esperada = !!(evAtual && evAtual.notas.includes(n) && evAtual.pendentes.has(n.m));
        const soando = !fora && this.modo === 'ouvir' && this.batida >= n.t && this.batida < n.t + n.d;
        // força: bloco claro = forte, apagado = suave (nas aulas com dinâmica a diferença é maior)
        const forca = din ? 0.3 + 0.7 * n.v : 0.72 + 0.28 * n.v;
        ctx.globalAlpha = fora ? 0.16 : acertou ? 0.62 : errou ? 0.38 : forca;
        if ((esperada || soando) && !fora) { ctx.shadowColor = rgbaHex(corMao, 0.9); ctx.shadowBlur = 18; }
        ctx.fillStyle = cor; caixa(x, topo, ww, alt, raio); ctx.fill();
        ctx.shadowBlur = 0;
        if (alt > 14) { // cauda um pouco mais escura: a parte de baixo, que chega primeiro, fica mais viva
          const g = ctx.createLinearGradient(0, topo, 0, topo + Math.min(alt, 90));
          g.addColorStop(0, 'rgba(8,9,14,0.3)'); g.addColorStop(1, 'rgba(8,9,14,0)');
          ctx.fillStyle = g; caixa(x, topo, ww, alt, raio); ctx.fill();
        }
        ctx.globalAlpha = fora ? 0.2 : 0.9;
        ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1;
        caixa(x + 0.5, topo + 0.5, ww - 1, alt - 1, raio - 0.5); ctx.stroke();
        if (din && n.v >= 0.7 && !fora && !acertou && !errou) { ctx.globalAlpha = 1; ctx.strokeStyle = cor; ctx.lineWidth = 1.5; caixa(x - 1.5, topo - 1.5, ww + 3, alt + 3, raio + 1.5); ctx.stroke(); }
        if (esperada) {
          ctx.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(performance.now() / 260));
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
          caixa(x - 1, topo - 1, ww + 2, alt + 2, raio + 1); ctx.stroke();
        }
        // rótulos: o nome da nota (letra C D E, ou o nome em português) em cima e o dedo num círculo embaixo
        if (!fora && ww > 9) {
          ctx.globalAlpha = (acertou || errou) ? 0.78 : 1;
          const nome = letras ? letras[n.m % 12] : (estado.prefs.nomes || !n.f ? rotuloNota(n) : '');
          const cx = x + ww / 2;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          let r = clamp(ww * 0.4, 6.5, 12);
          const fonteNome = t => `800 ${t}px ${letras ? fMono : fCorpo}`;
          let tamNome = clamp(ww * (letras ? 0.5 : 0.34), 9, letras ? 17 : 13);
          if (nome) { ctx.font = fonteNome(tamNome); const lw = ctx.measureText(nome).width; if (lw > ww - 3) tamNome = Math.max(7, tamNome * (ww - 3) / lw); }
          // o dedo aparece sempre: embaixo do nome quando a pílula é alta, ao lado quando é baixa e larga, e menor quando é baixa e estreita
          const circulo = (cx2, cy2, rr) => {
            ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx2, cy2, rr, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = acertou ? '#1f7a4f' : '#11131b'; ctx.font = `700 ${Math.round(rr * 1.25)}px ${fMono}`;
            ctx.fillText(String(n.f), cx2, cy2 + 0.5);
          };
          const escreverNome = (cx2, cy2, t) => { ctx.fillStyle = '#11131b'; ctx.font = fonteNome(t); ctx.fillText(nome, cx2, cy2); };
          if (n.f && nome) {
            let rr = r, tn = tamNome;
            if (alt < tn + 2 * rr + 6) { rr = Math.max(6, Math.min(rr, (alt - tn - 6) / 2)); if (alt < tn + 2 * rr + 6) tn = Math.max(7, alt - 2 * rr - 6); }
            ctx.font = fonteNome(tn); const lw = ctx.measureText(nome).width;
            if (alt >= tn + 2 * rr + 6 || ww < lw + 2 * rr + 6) {
              const cy = base - rr - 3; circulo(cx, cy, rr);
              escreverNome(cx, Math.max(cy - rr - 2 - tn / 2 - 1, tn / 2 + 1), tn);
            } else {
              // lado a lado: nome à esquerda, dedo à direita
              const rr2 = Math.min(r, (alt - 4) / 2), cy = topo + alt / 2;
              ctx.textAlign = 'left'; escreverNome(x + 3, cy + 0.5, tamNome); ctx.textAlign = 'center';
              circulo(x + ww - rr2 - 2, cy, rr2);
            }
          } else if (n.f && alt >= 2 * Math.min(r, 6.5) + 4) {
            r = Math.min(r, (alt - 4) / 2); circulo(cx, base - r - 3, r);
          } else if (nome && tamNome >= 7) {
            escreverNome(cx, topo + alt / 2 + 0.5, tamNome);
          }
          if (din && alt > 64) { ctx.font = `italic 700 ${clamp(ww * 0.4, 10, 13)}px Georgia, serif`; ctx.fillStyle = '#11131b'; ctx.globalAlpha = 0.75; ctx.fillText(dinamicaDe(n.v)[1], cx, topo + 14); }
        }
        ctx.globalAlpha = 1;
        // tecla acesa enquanto a nota soa (modo ouvir) ou nota esperada (praticar)
        if (soando) { marcas.set(n.m, { cor: corMao, rotulo: n.f ? String(n.f) : rotuloNota(n), sub: n.f ? rotuloNota(n) : '', textoCor: '#10121a' }); brilhos.push({ p, cor: corMao, forca: 1 }); }
      }
      if (evAtual) for (const n of evAtual.notas) if (evAtual.pendentes.has(n.m)) marcas.set(n.m, { cor: (n.h === 'D' ? corD : corE), contorno: '#ffffff', rotulo: n.f ? String(n.f) : rotuloNota(n), sub: n.f ? rotuloNota(n) : '', textoCor: '#10121a' });
      if (this.destaque && !this.tocando) for (const [m, d] of this.destaque) marcas.set(m, { cor: d.h === 'D' ? corD : corE, contorno: '#ffffff', rotulo: String(d.f), textoCor: '#10121a' });
      // mãos: quais dedos mostrar agora
      const dedos = [];
      if (this.destaque && !this.tocando) for (const [m, d] of this.destaque) dedos.push({ h: d.h, f: d.f, m });
      else if (this.modo === 'praticar' && evAtual) evAtual.notas.forEach(n => { if (evAtual.pendentes.has(n.m) && n.f) dedos.push({ h: n.h, f: n.f, m: n.m }); });
      else if (this.tocando) this.aula.notas.forEach(n => { if (n.f && (this.maos === 'todas' || n.h === this.maos) && this.batida >= n.t && this.batida < n.t + n.d) dedos.push({ h: n.h, f: n.f, m: n.m }); });
      else { const prox = this.ativas.filter(n => n.f && n.t >= this.batida - 1e-6).sort((a, b) => a.t - b.t); const t0 = prox.length ? prox[0].t : null; prox.forEach(n => { if (n.t === t0) dedos.push({ h: n.h, f: n.f, m: n.m }); }); }
      this.atualizarMaos(dedos, !this.tocando && !this.destaque && this.modo !== 'praticar');
      if (this.partitura) { const tAtual = this.modo === 'praticar' ? (evAtual ? evAtual.t : (this.terminou ? -1 : this.batida)) : this.batida; if (this.tocando || this.modo === 'praticar') this.partitura.marcar(tAtual); else this.partitura.limpar(); }
      const agora = performance.now();
      for (const [m, v] of Midi.teclas) if (!marcas.has(m) || this.modo === 'ouvir') marcas.set(m, { cor: css('--press'), rotulo: estado.prefs.nomes ? NOMES[m % 12] : '', textoCor: '#10121a' });
      for (const [m, f] of this.flash) { if (f.ate < agora) { this.flash.delete(m); continue; } if (f.cor) marcas.set(m, { cor: f.cor, rotulo: NOMES[m % 12], textoCor: '#ffffff' }); }
      // legenda das mãos (canto superior direito)
      const temD = this.aula.notas.some(n => n.h === 'D'), temE = this.aula.notas.some(n => n.h === 'E');
      if (temD || temE) {
        ctx.font = `600 11px ${css('--font-mono')}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        let lx = w - 10;
        const item = (cor, txt) => { ctx.fillStyle = textoPalco; ctx.fillText(txt, lx, 14); lx -= ctx.measureText(txt).width + 8; ctx.fillStyle = cor; ctx.beginPath(); ctx.arc(lx - 4, 14, 5, 0, Math.PI * 2); ctx.fill(); lx -= 22; };
        if (temE) item(corE, 'ESQUERDA');
        if (temD) item(corD, 'DIREITA');
      }
      if (temDinamica(this.aula)) {
        ctx.font = `600 11px ${css('--font-mono')}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = textoPalco;
        ctx.fillText('FORÇA: nota clara = forte, apagada = suave', w - 10, 32);
      }
      // etapa de uma mão só: aviso grande e a outra mão apagada
      const soMao = this.maos !== 'todas' ? this.maos : (temD && !temE ? 'D' : temE && !temD ? 'E' : null);
      if (soMao) {
        const txt = soMao === 'D' ? 'SÓ A MÃO DIREITA' : 'SÓ A MÃO ESQUERDA';
        ctx.font = `700 13px ${css('--font-mono')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        const lw = ctx.measureText(txt).width;
        ctx.fillStyle = soMao === 'D' ? corD : corE; ctx.globalAlpha = 0.95;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(8, 5, lw + 18, 20, 10) : ctx.rect(8, 5, lw + 18, 20); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = '#10121a'; ctx.fillText(txt, 17, 15);
      }
      const painelMaos = $('.maos', this.raiz);
      if (painelMaos) { painelMaos.classList.toggle('so-D', soMao === 'D'); painelMaos.classList.toggle('so-E', soMao === 'E'); }
      // seções
      ctx.font = `600 12px ${css('--font-mono')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      for (const s of this.secoes) {
        const y = ky - (s.t - b0) * ppb;
        if (y < 14 || y > ky) continue;
        const rot = s.rotulo.toUpperCase(), lw = ctx.measureText(rot).width;
        ctx.fillStyle = css('--stage'); ctx.globalAlpha = 0.85; ctx.fillRect(4, y - 20, lw + 12, 18);
        ctx.globalAlpha = 1; ctx.fillStyle = textoPalco;
        ctx.fillText(rot, 10, y - 5);
      }
      // linha de toque: faixa de luz e brilho nas teclas que soam ou que você acertou
      const faixaLuz = ctx.createLinearGradient(0, ky - 26, 0, ky);
      faixaLuz.addColorStop(0, 'rgba(255,255,255,0)'); faixaLuz.addColorStop(1, 'rgba(255,255,255,0.08)');
      ctx.fillStyle = faixaLuz; ctx.fillRect(0, ky - 26, w, 26);
      ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.fillRect(0, ky - 2, w, 2);
      for (const [m, f] of this.flash) { const pp = geo.pos.get(m); if (pp && f.cor) brilhos.push({ p: pp, cor: f.cor, forca: clamp((f.ate - agora) / 350, 0, 1) }); }
      for (const bl of brilhos) {
        const cx = bl.p.x + bl.p.w / 2, rr = Math.max(18, bl.p.w * 1.2);
        const g = ctx.createRadialGradient(cx, ky - 2, 0, cx, ky - 2, rr);
        g.addColorStop(0, rgbaHex(bl.cor, 0.75 * bl.forca)); g.addColorStop(1, rgbaHex(bl.cor, 0));
        ctx.fillStyle = g; ctx.fillRect(cx - rr, ky - 2 - rr, rr * 2, rr);
      }
      // nas peças em bemóis (Mi bemol, Fá maior...), as teclas pretas recebem o nome em bemol, igual ao das notas que caem
      desenharTeclado(ctx, geo, this.lo, this.hi, ky, kh, marcas, { nomes: estado.prefs.nomes, tabela: bemois ? NOMES_BEMOL : NOMES });
      // contagem
      if (this.tocando && this.batida < this.inicio) {
        const falta = Math.ceil(this.inicio - this.batida - 1e-6);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = `500 ${Math.min(96, ky * 0.4)}px ${css('--font-display')}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(this.compasso - falta + 1), w / 2, ky / 2);
      }
      // elogio no meio das notas a cada 10 notas seguidas sem errar
      if (this.modo === 'praticar' && this.elogio) {
        const idade = agora - this.elogio.desde;
        if (idade > 1400) this.elogio = null;
        else {
          const alfa = idade < 180 ? idade / 180 : idade > 1000 ? 1 - (idade - 1000) / 400 : 1;
          const sobe = 18 * Math.min(1, idade / 1400), tam = Math.round(Math.min(46, ky * 0.15));
          ctx.globalAlpha = clamp(alfa, 0, 1); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.font = `500 ${tam}px ${css('--font-display')}`;
          const larg = Math.max(ctx.measureText(this.elogio.texto).width, 150) + 44, cy0 = ky * 0.34 - sobe;
          ctx.fillStyle = 'rgba(10,11,16,0.72)'; caixa(w / 2 - larg / 2, cy0 - tam * 0.75, larg, tam * 1.95, 18); ctx.fill();
          ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 12; ctx.fillStyle = '#ffffff';
          ctx.fillText(this.elogio.texto, w / 2, ky * 0.34 - sobe);
          ctx.shadowBlur = 0; ctx.font = `600 13px ${css('--font-mono')}`; ctx.fillStyle = '#7FD8A4';
          ctx.fillText(`${this.elogio.n} notas sem errar`, w / 2, ky * 0.34 - sobe + tam * 0.85);
          ctx.globalAlpha = 1;
        }
      }
      if (this.flash.size && !this.tocando && !this._rf) { this._rf = true; requestAnimationFrame(() => { this._rf = false; this.desenhar(); }); }
    }
  }

  Player.metro = null;

  /* ------------------------------------------------------------ vistas */
  let playerAtual = null;
  function rota() {
    const h = (location.hash || '#hoje').slice(1);
    let vista = 'curso', aulaId = null;
    const primeiraVez = !estado.sessoes.length && !estado.prefs.introVista;
    if (h.startsWith('prova-') && provaDe(+h.slice(6))) vista = 'prova';
    else if (h === 'introducao' || ((h === 'hoje' || h === '') && primeiraVez)) vista = 'introducao';
    else if (h === 'hoje' || h === '') vista = 'hoje';
    else if (h.startsWith('aula-')) { aulaId = h.slice(5); vista = AULAS.has(aulaId) ? 'aula' : 'curso'; }
    else if (h === 'progresso') vista = 'progresso';
    else if (h === 'musicas' || h.startsWith('musica-')) vista = 'musicas';
    else if (h === 'ouvido' || h.startsWith('ouvido-')) vista = 'ouvido';
    Narr.parar(); Guia.parar(); Fluxo.parar();
    Jornada.ativa = vista === 'hoje';
    if (vista === 'aula' && Jornada.bloqueado()) { vista = 'hoje'; }
    if (playerAtual) { playerAtual.destruir(); playerAtual = null; }
    // limpa as vistas escondidas: assim nunca existem dois teclados (ou dois #player) na página
    $$('.vista').forEach(v => { v.hidden = v.id !== 'vista-' + vista; if (v.hidden) v.innerHTML = ''; });
    $$('.nav a').forEach(a => { if (a.dataset.nav === vista) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#nav-aula').href = '#aula-' + (aulaId || proximaAula());
    if (vista === 'prova') renderProva(+h.slice(6));
    if (vista === 'introducao') renderIntroducao();
    if (vista === 'hoje') renderHoje();
    if (vista === 'curso') renderCurso();
    if (vista === 'aula') renderAula(aulaId);
    if (vista === 'progresso') renderProgresso();
    if (vista === 'musicas') { if (h.startsWith('musica-')) renderMusica(h.slice(7)); else renderMusicas(); }
    if (vista === 'ouvido') renderOuvido(h.startsWith('ouvido-') ? h.slice(7) : null);
    window.scrollTo(0, 0);
    if (vista !== 'curso') AtivarSom.conferir();
  }
  window.addEventListener('hashchange', rota);
  document.addEventListener('midi-estado', () => { if (playerAtual) playerAtual.atualizarStatus(); });

  function chipStatus(id) {
    const s = statusAula(id);
    return s === 'ok' ? '<span class="chip ok">concluída</span>' : s === 'andamento' ? '<span class="chip andamento">praticando</span>' : '';
  }

  function renderCurso() {
    const el = $('#vista-curso');
    const prox = proximaAula();
    const algumaFeita = estado.sessoes.length > 0;
    const total = C.rotina.reduce((s, r) => s + r.min, 0);
    el.innerHTML = `
      <div class="abertura">
        <div class="intro">
          <span class="rotulo">${esc((C.curso || {}).rotulo || 'Piano em casa, pelo método de Chopin')}</span>
          <h1>${esc((C.curso || {}).titulo || 'A mão e o som primeiro. A partitura vem depois.')}</h1>
          <p class="texto">${esc((C.curso || {}).resumo || 'Cada aula tem explicação falada, um teclado animado com as notas e os dedos, e um modo de prática que escuta o seu piano pelo cabo e espera você acertar.')}</p>
          ${blocoNarracao('intro', 'Apresentação do curso', C.intro)}
          <div class="acoes">
            <a class="btn primario" href="#aula-${prox}">${algumaFeita ? 'Continuar' : 'Começar'}: aula ${idTexto(prox)}</a>
            <a class="btn" href="#progresso">Ver progresso</a>
          </div>
        </div>
        <figure class="abertura-fig" style="margin:0">
          <img src="img/cantar.jpg" alt="Pianista ao piano cantando a melodia enquanto toca" loading="eager" onerror="this.parentElement.remove()">
          <figcaption>“É preciso cantar se quiser tocar.” A posição de Chopin: direita em Mi, Fá#, Sol#, Lá#, Si; esquerda, em espelho, em Dó, Si♭, Lá♭, Sol♭, Fá.</figcaption>
        </figure>
      </div>

      <div class="secao">
        <h2>Como Chopin ensinava, e como isso vira o seu curso</h2>
        <div class="principios">
          ${C.principios.map(p => `<div><h3>${esc(p.t)}</h3><p>${esc(p.d)}</p></div>`).join('')}
        </div>
      </div>

      <div class="secao">
        <h2>Sua prática diária</h2>
        <div class="rotina">
          <div class="rotina-barra" role="img" aria-label="Rotina de ${total} minutos">
            ${C.rotina.map(r => `<div style="flex:${r.min}"><b>${esc(r.t)}</b><span>${r.min} min</span></div>`).join('')}
          </div>
          <div class="rotina-lista">${C.rotina.map(r => `<div><b>${esc(r.t)}</b> <span>· ${esc(r.d)}</span></div>`).join('')}</div>
          ${(C.receitas || []).length ? `<p class="texto suave" style="margin-top:14px">A jornada da aba Hoje muda com o nível, na ordem em que Chopin ensinava:</p>
          <div class="rotina-lista receitas">${C.receitas.map(r => `<div><b>Nível ${r.n} · ${esc(r.titulo)}</b> <span>· ${esc(r.blocos.join(' · '))}</span></div>`).join('')}</div>` : ''}
        </div>
      </div>

      ${(C.niveis && C.niveis.length ? C.niveis : [{ n: 0, titulo: 'Os módulos' }]).map(nv => {
        const mods = C.modulos.filter(m => (m.nivel || 0) === nv.n);
        if (!mods.length) return '';
        const ids = C.aulas.filter(a => mods.some(m => m.n === a.modulo)).map(a => a.id);
        const feitas = ids.filter(id => statusAula(id) === 'ok').length;
        return `<div class="secao nivel" id="nivel-${nv.n}">
          <div class="nivel-cab">
            <span class="rotulo">${nv.n ? `Nível ${nv.n}` : ''}${nv.semanas ? ` · ${esc(nv.semanas)}` : ''}${ids.length ? ` · ${feitas} de ${ids.length} aulas` : ''}</span>
            <h2>${esc(nv.titulo)}</h2>
            ${nv.descricao ? `<p class="texto suave">${esc(nv.descricao)}</p>` : ''}
            ${nv.meta ? `<p class="texto"><b>Ao terminar:</b> ${esc(nv.meta)}</p>` : ''}
          </div>
          <div class="modulos">${mods.map(moduloHTML).join('')}</div>
          ${provaDe(nv.n) ? `<div class="prova-linha"><span class="rotulo">Fim do nível</span><a href="#prova-${nv.n}" class="btn ${provaPassada(nv.n) ? '' : 'primario'}">${esc(provaDe(nv.n).titulo)} →</a>${provaPassada(nv.n) ? '<span class="chip ok">aprovada</span>' : nivelCompleto(nv.n) ? '<span class="chip andamento">liberada</span>' : '<span class="chip">abre ao concluir as aulas</span>'}</div>` : ''}
        </div>`;
      }).join('')}

      <div class="secao">
        <h2>Depois do curso</h2>
        <ul class="depois">${C.depois.map(d => `<li>${esc(d)}</li>`).join('')}</ul>
      </div>

      <div class="secao">
        <h2>Fontes</h2>
        <ul class="fontes">${C.fontes.map(f => `<li>${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.t)}</a>` : esc(f.t)}</li>`).join('')}</ul>
      </div>`;
  }
  function renderProva(n) {
    const el = $('#vista-prova');
    const pr = provaDe(n);
    const p = estado.provas[n] || { itens: {} };
    const feitos = pr.itens.filter(it => p.itens[it.id]).length;
    const prox = pr.itens.find(it => !p.itens[it.id]);
    const liberada = nivelCompleto(n);
    el.innerHTML = `<div style="display:grid;gap:24px">
      <div class="aula-cab"><span class="rotulo">Prova de nível · ${feitos} de ${pr.itens.length} itens aprovados</span><h1>${esc(pr.titulo)}</h1>
        <div class="barra-prog" aria-hidden="true"><div style="width:${Math.round(100 * feitos / pr.itens.length)}%"></div></div></div>
      ${blocoNarracao('prova-' + n, 'Briefing da prova', pr.briefing)}
      <div class="peca-box"><div class="peca-info"><span class="rotulo">Critério de aprovação</span>
        <p class="texto"><b>100% das notas certas</b>, <b>tempo na meta</b> do exercício e <b>regularidade de pelo menos 90%</b> (nenhum humano é um metrônomo: a tolerância é de mais ou menos dez por cento entre uma nota e outra). Onde a aula mede legato, nenhum buraco; onde mede dinâmica ou equilíbrio, a mesma meta da aula.</p>
        <p class="aviso">Cada item pode ser repetido quantas vezes for preciso. A prova fica aberta até todos passarem; o nível seguinte só abre depois dela.</p></div>
        ${p.concluida ? `<div class="veredito"><span class="selo" style="background:color-mix(in srgb, var(--ok) 18%, transparent);color:var(--ok)">Aprovado</span><h3>Prova concluída em ${esc(p.concluida)}. O nível ${n + 1} está aberto.</h3></div><div class="linha-botoes"><a class="btn primario" href="#hoje">Seguir para a jornada →</a></div>`
          : liberada ? `<div class="linha-botoes"><a class="btn primario" href="#aula-${prox ? prox.id : pr.itens[0].id}">${feitos ? 'Continuar a prova' : 'Começar a prova'} →</a></div>`
          : `<p class="aviso">A prova abre quando todas as aulas do nível ${n} estiverem concluídas. <a href="#aula-${proximaAula()}">Continuar o nível ${n} →</a></p>`}
      </div>
      <div class="secao" style="padding-top:0"><h2>Os itens</h2>
        <ol class="etapas" style="max-height:none">${pr.itens.map((it, k) => `<li><a class="etapa" href="#aula-${it.id}" ${prox && prox.id === it.id ? 'aria-current="step"' : ''}>
          <span class="n">${k + 1}</span><span class="t"><b>${esc(it.titulo)}</b><br><span class="suave" style="font-size:.85rem">${esc(it.tecnica)}</span></span>${p.itens[it.id] ? '<span class="chip ok">aprovado</span>' : prox && prox.id === it.id ? '<span class="chip">próximo</span>' : ''}</a></li>`).join('')}</ol>
      </div></div>`;
  }
  function renderItemProva(a) {
    const el = $('#vista-aula');
    const pr = provaDe(a.prova);
    const k = pr.itens.findIndex(it => it.id === a.id);
    const prox = pr.itens[k + 1], ok = itemProvaOk(a.id);
    el.innerHTML = `<div style="display:grid;gap:22px">
      <div class="aula-cab"><span class="rotulo">${esc(pr.titulo)} · item ${k + 1} de ${pr.itens.length}</span><h1>${esc(a.titulo)}</h1>
        <p class="texto suave">${esc(a.resumo)}</p>
        <div class="meta"><span>♩ = ${a.bpm}</span><span>${a.compasso}/4</span>${a.maos ? `<span>${{ D: 'mão direita', E: 'mão esquerda', DE: 'mãos juntas', 'D,E': 'uma mão de cada vez' }[a.maos]}</span>` : ''}${ok ? '<span class="chip ok">aprovado</span>' : ''}</div></div>
      ${blocoNarracao('aula-' + a.id, 'O que é esta técnica', a.narracao)}
      ${htmlPlayer(a)}
      <div id="resultado"></div>
      <div class="aula-info"><div><h3>O que fazer</h3><ol>${a.passos.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
        <div><h3>O que observar</h3><ul>${a.foco.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="criterio"><span class="rotulo">Para passar na prova</span><p>${esc(a.criterio)}</p></div></div></div>
      ${historicoAula(a.id)}
      <div class="navaulas"><a class="btn" href="#prova-${a.prova}">← Voltar à prova</a>${prox ? `<a class="btn" href="#aula-${prox.id}">Item ${k + 2} →</a>` : '<span></span>'}</div></div>`;
    montarPlayer(a, {
      aoResultado: ({ r }) => { if (r.passou && !r.parcial) { marcarItemProva(a.id); const cab = $('.aula-cab .meta'); if (cab && !cab.querySelector('.chip')) cab.insertAdjacentHTML('beforeend', '<span class="chip ok">aprovado</span>'); } },
      aoPassar: () => { location.hash = prox ? 'aula-' + prox.id : 'prova-' + a.prova; },
      ultimo: !prox,
    });
  }
  function renderIntroducao() {
    const el = $('#vista-introducao');
    const I = C.introducao || {};
    const mods = nv => C.modulos.filter(m => (m.nivel || 0) === nv.n);
    el.innerHTML = `<div style="display:grid;gap:30px">
      <div class="aula-cab">
        <span class="rotulo">Introdução · piano em casa, pelo método de Chopin</span>
        <h1>${esc(I.titulo || 'Introdução')}</h1>
        <p class="texto">${esc(I.chegada || '')}</p>
        ${I.narracao ? blocoNarracao('introducao', 'Ouça a introdução', I.narracao) : ''}
        <div class="linha-botoes"><a class="btn primario" href="#hoje" id="intro-comecar">Começar a jornada de hoje →</a><a class="btn" href="#curso">Ver todos os módulos</a></div>
      </div>
      <div class="secao">
        <h2>Onde você vai chegar, nível a nível</h2>
        <div class="tabela-wrap"><table>
          <thead><tr><th>Nível</th><th>Equivale a (ABRSM)</th><th>Royal Conservatory</th><th>Dificuldade Henle</th><th>Obras do nível</th></tr></thead>
          <tbody>${(I.equivalencias || []).map(e => `<tr><td><b>${e.nivel} · ${esc(e.nome)}</b></td><td>${esc(e.abrsm)}</td><td>${esc(e.rcm)}</td><td class="num">${esc(e.henle)}</td><td style="white-space:normal;min-width:220px">${esc(e.obras)}</td></tr>`).join('')}</tbody>
        </table></div>
        <p class="aviso">ABRSM e Royal Conservatory são os dois sistemas de exames graduados mais usados no mundo; Henle é a escala de dificuldade da editora das edições urtext (1 fácil, 9 muito difícil). As equivalências são aproximadas, pelo repertório de cada nível.</p>
      </div>
      <div class="secao">
        <h2>O que você vai aprender</h2>
        <div class="principios">${(I.aprende || []).map(x => `<div><h3>${esc(x.t)}</h3><p>${esc(x.d)}</p></div>`).join('')}</div>
      </div>
      <div class="secao">
        <h2>O caminho, módulo a módulo</h2>
        <div class="niveis-prog">${(C.niveis || []).map(nv => `<div class="nivel-prog"><div class="cab"><b>Nível ${nv.n} · ${esc(nv.titulo)}</b><span class="mono">${esc(nv.semanas || '')}</span></div>
          <p class="suave" style="font-size:.92rem">${esc(nv.descricao || '')}</p>
          <ul class="aulas" style="margin-top:6px">${mods(nv).map(m => `<li><span class="plano"><span class="id">${m.n}</span><span class="t">${esc(m.titulo)}</span></span></li>`).join('')}</ul>
          ${nv.meta ? `<p class="texto" style="font-size:.92rem"><b>Ao terminar:</b> ${esc(nv.meta)}</p>` : ''}</div>`).join('')}</div>
      </div>
      <div class="secao">
        <h2>Como funciona</h2>
        <ol class="aula-info" style="display:grid;gap:8px;padding-left:1.2em">${(I.como || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
        <p class="texto"><b>Quanto tempo leva:</b> ${esc(I.tempo || '')}</p>
      </div>
      <div class="linha-botoes"><a class="btn primario" href="#hoje" id="intro-comecar-2">Começar a jornada de hoje →</a></div>
    </div>`;
    const marcar = () => { estado.prefs.introVista = true; salvar(); };
    $('#intro-comecar').addEventListener('click', marcar); $('#intro-comecar-2').addEventListener('click', marcar);
  }
  function moduloHTML(m) {
    const aulas = C.aulas.filter(a => a.modulo === m.n);
    return `<article class="modulo" data-pronto="${m.pronto}">
      <div class="num">${m.n}</div>
      <div class="cab"><h3 style="font-size:1.15rem">${esc(m.titulo)}</h3><span class="rotulo">${esc(m.semanas || '')}</span>${m.pronto ? '' : '<span class="chip">em preparação</span>'}</div>
      <div class="corpo">
        <p class="ideia">${esc(m.ideia)}</p>
        <p class="texto"><b>Objetivo:</b> ${esc(m.objetivo)}</p>
        ${m.narracao ? blocoNarracao('modulo-' + m.n, 'Explicação do módulo ' + m.n, m.narracao) : ''}
        <ul class="aulas">
          ${m.pronto ? aulas.map(a => `<li><a href="#aula-${a.id}"><span class="id">${idTexto(a.id)}</span><span class="t">${esc(a.titulo)}</span></a>${a.tipo === 'repertorio' ? '<span class="chip">peça</span>' : ''}${chipStatus(a.id)}</li>`).join('')
            : (m.aulas || []).map((t, i) => `<li><span class="plano"><span class="id">${m.n}.${i + 1}</span><span class="t">${esc(t)}</span></span></li>`).join('')}
        </ul>
        ${m.ouvir ? `<a class="ouvir-link" href="${esc(m.ouvir.url)}" target="_blank" rel="noopener">Para ouvir: ${esc(m.ouvir.rotulo)}</a>` : ''}
      </div>
    </article>`;
  }
  function desenharPosicao() {
    const cv = $('#cv-posicao'); if (!cv) return;
    const pinta = () => {
      const { ctx, w, h } = prepararCanvas(cv);
      ctx.clearRect(0, 0, w, h);
      const lo = 50, hi = 74;
      const geo = geometria(lo, hi, w);
      const marcas = new Map();
      [[64, 1], [66, 2], [68, 3], [70, 4], [71, 5]].forEach(([m, f]) => marcas.set(m, { cor: css('--rh'), rotulo: String(f), textoCor: '#10121a' }));
      [[60, 1], [58, 2], [56, 3], [54, 4], [53, 5]].forEach(([m, f]) => marcas.set(m, { cor: css('--lh'), rotulo: String(f), textoCor: '#10121a' }));
      desenharTeclado(ctx, geo, lo, hi, 0, h, marcas, {});
    };
    pinta();
    new ResizeObserver(pinta).observe(cv);
  }

  function renderAula(id) {
    const a = AULAS.get(id);
    const el = $('#vista-aula');
    if (a.prova) { renderItemProva(a); return; }
    if (aulaTrancada(id)) {
      const n = nivelDaAula(id) - 1;
      el.innerHTML = `<div style="display:grid;gap:22px"><div class="aula-cab"><span class="rotulo">Nível ${n + 1} · trancado</span><h1>${idTexto(id)} · ${esc(a.titulo)}</h1>
        <p class="texto">Esta aula abre depois da <b>prova do nível ${n}</b>: a reavaliação de cada técnica do nível, com 100% das notas certas e o tempo na meta.${nivelCompleto(n) ? '' : ' Antes dela, faltam aulas do nível ' + n + '.'}</p>
        <div class="linha-botoes">${nivelCompleto(n) ? `<a class="btn primario" href="#prova-${n}">Fazer a prova do nível ${n} →</a>` : `<a class="btn primario" href="#aula-${proximaAula()}">Continuar o nível ${n} →</a>`}<a class="btn" href="#curso">Ver o curso</a></div></div></div>`;
      return;
    }
    const mod = C.modulos.find(m => m.n === a.modulo);
    const i = ORDEM.indexOf(id);
    const ant = ORDEM[i - 1], prox = ORDEM[i + 1];
    const maosOp = a.maos === 'DE' || a.maos === 'D,E';
    const cab = `
      <div class="aula-cab">
        <span class="rotulo">Módulo ${a.modulo} · ${esc(mod.titulo)}</span>
        <h1>${idTexto(id)} · ${esc(a.titulo)}</h1>
        <p class="texto suave">${esc(a.resumo)}</p>
        <div class="meta">
          ${a.bpm ? `<span>♩ = ${a.bpm}</span>` : ''}${a.compasso ? `<span>${a.compasso}/4</span>` : ''}<span>${a.minutos} min</span>
          ${a.maos ? `<span>${{ D: 'mão direita', E: 'mão esquerda', DE: 'mãos juntas', 'D,E': 'uma mão de cada vez' }[a.maos]}</span>` : ''}
          ${chipStatus(id)}
        </div>
      </div>`;
    const navAulas = `<div class="navaulas">
        ${ant ? `<a class="btn" href="#aula-${ant}">← ${idTexto(ant)}</a>` : '<span></span>'}
        ${prox ? `<a class="btn" href="#aula-${prox}">${idTexto(prox)} →</a>` : '<a class="btn" href="#curso">Ver o curso</a>'}
      </div>`;
    const info = `
      <div class="aula-info">
        <div>
          <h3>Passo a passo</h3>
          <ol>${a.passos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>
        </div>
        <div>
          <h3>O que observar</h3>
          <ul>${a.foco.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
          <div class="criterio"><span class="rotulo">Para passar</span><p>${esc(a.criterio)}</p><div class="concluir-manual"><button class="btn" type="button" data-concluir="${a.id}">✓ Marcar como concluída e seguir</button><small>Para quando você já treinou bastante e quer seguir sem a aprovação do site. A aula fica marcada como concluída por você, e dá para refazer depois.</small></div></div>
        </div>
      </div>`;

    if (a.tipo === 'guia') {
      const diasFeitos = new Set(estado.sessoes.filter(s => s.aula === id).map(s => s.dia));
      el.innerHTML = `<div style="display:grid;gap:22px">${cab}
        ${blocoNarracao('aula-' + id, 'Explicação da aula', a.narracao)}
        ${figurasHTML(a)}
        <div class="guia"><ol>${a.passos.map(p => `<li><span>${esc(p)}</span></li>`).join('')}</ol></div>
        <div class="linha-botoes">
          <button class="btn primario" type="button" id="fiz-hoje" ${diasFeitos.has(hojeStr()) ? 'disabled' : ''}>${diasFeitos.has(hojeStr()) ? 'Feito hoje' : 'Fiz a rotina hoje'}</button>
          <span class="aviso">${diasFeitos.size} de 3 dias feitos${statusAula(id) === 'ok' ? ' · aula concluída' : ''}</span>
        </div>
        <div class="criterio"><span class="rotulo">Para passar</span><p>${esc(a.criterio)}</p><div class="concluir-manual"><button class="btn" type="button" data-concluir="${a.id}">✓ Marcar como concluída e seguir</button><small>Para quando você já treinou bastante e quer seguir sem a aprovação do site. A aula fica marcada como concluída por você, e dá para refazer depois.</small></div></div>
        ${navAulas}</div>`;
      $('#fiz-hoje').addEventListener('click', () => {
        registrarSessao({ quando: new Date().toISOString(), dia: hojeStr(), aula: id, minutos: a.minutos, completa: true });
        const dias = new Set(estado.sessoes.filter(s => s.aula === id).map(s => s.dia));
        if (dias.size >= 3) { estado.status[id] = { concluida: hojeStr() }; salvar(); }
        renderAula(id);
      });
      return;
    }

    if (a.tipo === 'repertorio') {
      const peca = (C.biblioteca || []).find(p => p.id === a.peca);
      const mus = peca ? musicaDaPeca(peca.id) : null;
      const prog = mus ? progressoMusica(mus) : null;
      el.innerHTML = `<div style="display:grid;gap:22px">${cab}
        ${blocoNarracao('aula-' + id, 'Guia de estudo da peça', a.narracao)}
        ${peca ? `<div class="peca-box">
          <div class="peca-info">
            <span class="rotulo">Peça · ${esc(peca.nivelTexto || '')}</span>
            <h3 class="peca-titulo">${esc(peca.compositor)} · ${esc(peca.titulo)}</h3>
            <p class="suave">${esc(peca.descricao || '')}</p>
            ${prog ? `<div class="barra-prog" aria-hidden="true"><div style="width:${prog.total ? Math.round(100 * prog.feitas / prog.total) : 0}%"></div></div><p class="aviso">${prog.feitas} de ${prog.total} etapas do plano de estudo${prog.prox ? ` · próxima: ${esc(prog.prox.titulo)}` : ''}</p>` : '<p class="aviso">O plano de estudo divide a peça em partes: cada parte com uma mão de cada vez, depois juntas, depois ligada à anterior, até a peça inteira no tempo original.</p>'}
            <p class="aviso">Partitura e MIDI: ${peca.fonteUrl ? `<a href="${esc(peca.fonteUrl)}" target="_blank" rel="noopener">${esc(peca.fonte || 'fonte')}</a>` : esc(peca.fonte || '')}${peca.licenca ? ` · ${esc(peca.licenca)}` : ''}</p>
          </div>
          <div class="linha-botoes">
            <button class="btn primario" type="button" id="btn-peca">${mus ? 'Continuar o plano de estudo' : 'Criar o plano de estudo'}</button>
            ${peca.ouvirUrl ? `<a class="btn" href="${esc(peca.ouvirUrl)}" target="_blank" rel="noopener">Ouvir uma gravação</a>` : ''}
            <span class="aviso" id="peca-msg" aria-live="polite"></span>
          </div>
        </div>` : '<p class="aviso">Peça não encontrada na biblioteca.</p>'}
        ${info}
        ${navAulas}</div>`;
      const b = $('#btn-peca');
      if (b) b.addEventListener('click', async () => {
        b.disabled = true; $('#peca-msg').textContent = mus ? '' : 'Carregando a peça…';
        try { const m = await abrirPeca(peca); location.hash = 'musica-' + m.id; }
        catch (e) { $('#peca-msg').textContent = 'Não consegui carregar a peça (' + e.message + '). Verifique a conexão e tente de novo.'; b.disabled = false; }
      });
      return;
    }

    el.innerHTML = `<div style="display:grid;gap:22px">${cab}
      ${a.tipo === 'pratica' ? blocoAulaGuiada(a) : blocoNarracao('aula-' + id, 'Explicação da aula', a.narracao)}
      ${figurasHTML(a)}
      ${htmlPlayer(a)}
      <div id="resultado"></div>
      ${info}
      ${historicoAula(id)}
      ${navAulas}</div>`;
    montarPlayer(a, { aoPassar: () => { if (prox && !Jornada.bloqueado()) location.hash = aulaTrancada(prox) ? 'prova-' + (nivelDaAula(prox) - 1) : 'aula-' + prox; else location.hash = 'curso'; }, ultimo: !prox });
  }

  function videoHTML(v) {
    if (!v) return '';
    return `<figure class="figura video-aula">
      <video controls playsinline preload="metadata" poster="${esc(v.poster || '')}" src="${esc(v.src)}" aria-label="${esc(v.titulo)}"></video>
      <figcaption><b>${esc(v.titulo)}${v.min ? ` <span class="mono suave">· ${esc(v.min)}</span>` : ''}</b><span>${esc(v.texto || '')}</span>
        ${v.links && v.links.length ? `<details class="links-externos"><summary>Ver também: aulas de outros professores</summary><ul>${v.links.map(l => `<li><a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.t)}</a><small>${esc(l.q || '')}</small></li>`).join('')}</ul></details>` : ''}</figcaption>
    </figure>`;
  }
  function figurasHTML(a) {
    if ((!a.figuras || !a.figuras.length) && !a.video) return '';
    return `<div class="figuras">${videoHTML(a.video)}${(a.figuras || []).map(f => `<figure class="figura">
        ${f.img ? `<img class="ilustracao" src="img/${esc(f.img)}" alt="${esc(f.titulo)}, ilustração" loading="lazy" onerror="this.remove()">` : ''}
        ${f.anim ? `<div class="anim" aria-label="${esc(f.titulo)}, animação">${[1, 2, 3].map(k => `<img src="img/${esc(f.anim)}-${k}.jpg" alt="" loading="lazy" style="--k:${k - 1}" onerror="this.parentElement.remove()">`).join('')}</div>` : ''}
        <figcaption><b>${esc(f.titulo)}</b><span>${esc(f.legenda)}</span></figcaption>
      </figure>`).join('')}</div>`;
  }
  function htmlPlayer(a) {
    const p = estado.prefs, chave = a.chaveTempo || 'tempo', tv = p[chave] ?? 1;
    const maosOp = a.maos === 'DE' || a.maos === 'D,E';
    return `<div class="player ${a.leitura ? 'leitura' : ''}" id="player">
        ${a.leitura ? '<p class="aviso leitura-aviso">Leitura à primeira vista: o teclado animado fica escondido. Leia a partitura e toque. Em <b>Ouvir</b> você confere o trecho depois de tentar.</p>' : ''}
        ${a.guia ? `<div class="guia-barra" id="guia-barra"><button class="btn primario" type="button" data-guia="iniciar">▶ Aula guiada</button>
          <span class="aviso">A narração explica cada passo e o teclado mostra junto: teclas acesas com os dedos e trechos tocados.</span></div>` : ''}
        <div class="controles">
          <div class="seg" role="group" aria-label="Modo">
            <button type="button" data-modo="ouvir" aria-pressed="true">▶ Ouvir</button>
            <button type="button" data-modo="praticar" aria-pressed="false">▶ Praticar</button>
          </div>
          ${maosOp ? `<div class="seg" role="group" aria-label="Mãos">
            <button type="button" data-maos="todas" aria-pressed="true">Ambas</button>
            <button type="button" data-maos="D" aria-pressed="false">Direita</button>
            <button type="button" data-maos="E" aria-pressed="false">Esquerda</button>
          </div>` : ''}
          <label class="campo" for="tempo">Tempo <input id="tempo" type="range" min="${a.chaveTempo ? 0.3 : 0.5}" max="1.25" step="0.05" value="${tv}"> <b id="tempo-txt">♩ = ${Math.round(a.bpm * tv)}</b></label>
          <label class="chk"><input type="checkbox" id="metronomo" ${(a.leitura ? p.metronomoLeitura !== false : p.metronomo) ? 'checked' : ''}> Metrônomo</label>
          <label class="chk"><input type="checkbox" id="nomes" ${p.nomes ? 'checked' : ''}> Nomes das notas</label>
          <label class="chk" title="A letra da nota (C D E F G A B, com # ou b) no topo de cada nota que cai"><input type="checkbox" id="letras-chk" ${p.letras !== false ? 'checked' : ''}> Letras (C D E)</label>
          <label class="chk"><input type="checkbox" id="repetir" ${p.repetir ? 'checked' : ''}> Repetir</label>
          ${window.Partitura && window.Partitura.disponivel() && a.notas.length ? `<label class="chk"><input type="checkbox" id="partitura-chk" ${p.partitura ? 'checked' : ''}> Partitura</label>` : ''}
          <label class="chk" title="Explica, demonstra, entra em Praticar e avança sozinho"><input type="checkbox" id="fluxo-chk" ${p.fluxo !== false ? 'checked' : ''}> Automático</label>
          <label class="chk" title="Avisos falados do treinador a cada erro (o texto continua aparecendo)"><input type="checkbox" id="voz-chk" ${p.treinadorVoz !== false ? 'checked' : ''}> Voz do treinador</label>
          <label class="chk" title="Enquanto você toca, esconde o resto da tela e deixa só o teclado, as mãos e o treinador"><input type="checkbox" id="foco-chk" ${p.foco !== false ? 'checked' : ''}> Foco ao tocar</label>
          <span class="som-estado" title="Amostras do Salamander Grand Piano (Yamaha C5). Se aparecer “sintetizado”, recarregue a página com internet.">Som: ${Som.descricao}</span>
        </div>
        <div class="palco"><canvas aria-label="Teclado animado: as notas descem até as teclas que você deve apertar"></canvas></div>
        <div class="treinador" id="treinador"><div class="tr-msg" id="tr-msg" aria-live="assertive">O treinador avisa na hora: tecla errada, nota atrasada ou apressada.</div><div class="tr-barras" id="tr-barras" aria-label="Últimas notas: altura da barra = quanto o tempo variou"></div>
          <div class="tr-atalhos"><button type="button" class="chip-btn" data-atalho="voz" aria-pressed="${p.treinadorVoz !== false}" title="Liga ou desliga os avisos falados do treinador (o texto continua aparecendo)">${p.treinadorVoz !== false ? '🔊' : '🔇'} Voz do treinador</button><button type="button" class="chip-btn" data-atalho="nomes" aria-pressed="${!!p.nomes}" title="Mostra o nome das notas nas teclas e nas notas que caem">♪ Nomes das notas</button><button type="button" class="chip-btn" data-atalho="letras" aria-pressed="${p.letras !== false}" title="A letra da nota (C D E F G A B, com # ou b) no topo de cada nota que cai">A B C Letras</button><button type="button" class="chip-btn" data-atalho="metronomo" aria-pressed="${a.leitura ? p.metronomoLeitura !== false : !!p.metronomo}" title="Cliques no pulso, com um compasso de contagem antes de começar${a.leitura ? '. Nas leituras à primeira vista vem ligado, porque o teclado animado fica escondido' : ''}">◔ Metrônomo</button></div></div>
        <div class="maos">${maoSVG('E')}<p class="legenda-mao" aria-live="polite"></p>${maoSVG('D')}</div>
        ${window.Partitura && window.Partitura.disponivel() && a.notas.length ? `<div class="partitura" id="partitura" ${p.partitura ? '' : 'hidden'} aria-label="Partitura do exercício"></div>` : ''}
        <div class="transporte">
          <button class="btn primario tocar" type="button" data-acao="tocar"></button>
          <button class="btn" type="button" data-acao="reiniciar">Do início</button>
          <div class="barra-prog" aria-hidden="true"><div></div></div>
          ${a.secoes.length ? `<div class="secoes-chips">${a.secoes.map(s => `<button type="button" data-ir="${s.t}">${esc(s.rotulo)}</button>`).join('')}</div>` : ''}
        </div>
        <p class="status" aria-live="polite"></p>
      </div>`;
  }

  function montarPlayer(a, opts = {}) {
    const p = estado.prefs, chave = a.chaveTempo || 'tempo';
    const raiz = $('#player');
    const pl = playerAtual = new Player(raiz, a);
    pl.opts = opts;
    pl.atualizarTransporte();
    raiz.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (!Fluxo.clicando && Fluxo.ativo && (b.dataset.modo || b.dataset.acao || b.dataset.guia)) { const guiaRodando = Guia.ativo; Fluxo.parar(); if (guiaRodando && b.dataset.guia) { /* o botão da guia ainda age abaixo */ } }
      if (b.dataset.guia) {
        if (b.dataset.guia === 'iniciar' && !Guia.ativo) { Som.iniciar(); rodarGuia(a, pl); }
        if (b.dataset.guia === 'pular') Guia.pular();
        if (b.dataset.guia === 'parar') Guia.parar();
        return;
      }
      if (Guia.ativo) Guia.parar();
      if (b.dataset.modo) {
        const mesmo = pl.modo === b.dataset.modo;
        $$('[data-modo]', raiz).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        if (!mesmo) { pl.definirModo(b.dataset.modo); $('#resultado').innerHTML = ''; }
        if (b.dataset.modo === 'praticar' && Midi.estado === 'pedir') Midi.iniciar(true);
        if (mesmo && pl.tocando) pl.parar(); else { Narr.parar(); pl.tocar(); }
        pl.atualizarStatus();
      }
      if (b.dataset.maos) { $$('[data-maos]', raiz).forEach(x => x.setAttribute('aria-pressed', String(x === b))); pl.definirMaos(b.dataset.maos); }
      if (b.dataset.acao === 'tocar') { if (pl.tocando) pl.parar(); else { Narr.parar(); pl.tocar(); } pl.atualizarStatus(); }
      if (b.dataset.acao === 'reiniciar') { pl.reiniciar(); $('#resultado').innerHTML = ''; }
      if (b.dataset.ir != null) pl.irPara(+b.dataset.ir);
    });
    $('#tempo').addEventListener('input', e => {
      p[chave] = +e.target.value; salvar();
      $('#tempo-txt').textContent = `♩ = ${Math.round(a.bpm * p[chave])}`;
      pl.reancorar();
    });
    function definirMetronomo(ligado) {
      if (a.leitura) p.metronomoLeitura = ligado; else p.metronomo = ligado;
      salvar();
      if (pl.tocando && pl.modo === 'praticar') { if (ligado) Player.metronomoLivre(pl.bpm * pl.fator, pl.compasso, Som.ctx.currentTime + 0.05); else Player.metro && Player.metro.parar(); }
      sincronizarAtalhos();
    }
    $('#metronomo').addEventListener('change', e => definirMetronomo(e.target.checked));
    $('#nomes').addEventListener('change', e => { p.nomes = e.target.checked; salvar(); pl.desenhar(); sincronizarAtalhos(); });
    const letrasChk = $('#letras-chk'); if (letrasChk) letrasChk.addEventListener('change', e => { p.letras = e.target.checked; salvar(); pl.desenhar(); sincronizarAtalhos(); });
    $('#repetir').addEventListener('change', e => { p.repetir = e.target.checked; salvar(); });
    const vozChk = $('#voz-chk'); if (vozChk) vozChk.addEventListener('change', e => { p.treinadorVoz = e.target.checked; salvar(); sincronizarAtalhos(); });
    // atalhos na barra do treinador: os mesmos ajustes, à mão enquanto se toca
    function sincronizarAtalhos() {
      const bv = $('[data-atalho="voz"]', raiz), bn = $('[data-atalho="nomes"]', raiz);
      if (bv) { bv.setAttribute('aria-pressed', String(p.treinadorVoz !== false)); bv.textContent = (p.treinadorVoz !== false ? '🔊' : '🔇') + ' Voz do treinador'; }
      if (bn) bn.setAttribute('aria-pressed', String(!!p.nomes));
      const bl = $('[data-atalho="letras"]', raiz), lChk = $('#letras-chk', raiz);
      if (bl) bl.setAttribute('aria-pressed', String(p.letras !== false));
      if (lChk) lChk.checked = p.letras !== false;
      const bm = $('[data-atalho="metronomo"]', raiz), mChk = $('#metronomo', raiz), mLig = a.leitura ? p.metronomoLeitura !== false : !!p.metronomo;
      if (bm) bm.setAttribute('aria-pressed', String(mLig));
      if (mChk) mChk.checked = mLig;
      if (vozChk) vozChk.checked = p.treinadorVoz !== false;
      const nomesChk = $('#nomes', raiz); if (nomesChk) nomesChk.checked = !!p.nomes;
    }
    $$('[data-atalho]', raiz).forEach(b => b.addEventListener('click', () => {
      if (b.dataset.atalho === 'voz') { p.treinadorVoz = p.treinadorVoz === false; if (!p.treinadorVoz) { Guia.cancelado = true; Narr.parar(); } }
      if (b.dataset.atalho === 'nomes') { p.nomes = !p.nomes; pl.desenhar(); }
      if (b.dataset.atalho === 'letras') { p.letras = p.letras === false; pl.desenhar(); }
      if (b.dataset.atalho === 'metronomo') { definirMetronomo(!(a.leitura ? p.metronomoLeitura !== false : !!p.metronomo)); return; }
      salvar(); sincronizarAtalhos();
    }));
    const focoChk = $('#foco-chk'); if (focoChk) focoChk.addEventListener('change', e => { p.foco = e.target.checked; salvar(); pl.aplicarFoco(); });
    const fluxoChk = $('#fluxo-chk');
    if (fluxoChk) fluxoChk.addEventListener('change', e => { p.fluxo = e.target.checked; salvar(); if (!p.fluxo) Fluxo.parar(); else Fluxo.quandoPuder(() => Fluxo.pratica(a, pl, opts.aoPassar)); });
    const partEl = $('#partitura');
    if (partEl) {
      let larguraAnt = 0;
      pl.desenharPartitura = () => { if (partEl.hidden) return; const w = partEl.clientWidth; if (w === larguraAnt) return; larguraAnt = w; try { pl.partitura = window.Partitura.render(partEl, a); } catch (e) { partEl.innerHTML = '<p class="aviso">Não consegui desenhar a partitura deste trecho.</p>'; pl.partitura = null; } };
      pl.desenharPartitura();
      new ResizeObserver(() => pl.desenharPartitura()).observe(partEl);
      const chk = $('#partitura-chk');
      if (chk) chk.addEventListener('change', e => { p.partitura = e.target.checked; salvar(); partEl.hidden = !p.partitura; if (p.partitura) { larguraAnt = 0; pl.desenharPartitura(); } });
    }
    raiz.addEventListener('resultado', ev => { mostrarResultado(a, ev.detail); if (opts.aoResultado) opts.aoResultado(ev.detail); Fluxo.resultado(a, pl, ev.detail.r, opts); });
    // repetir depois do relatório: com a aula guiada (explicação, demonstração e a sua vez) ou direto na prática
    $('#resultado').addEventListener('click', e => {
      const b = e.target.closest('[data-res]'); if (!b || playerAtual !== pl) return;
      Fluxo.parar(); pl.reiniciar(); $('#resultado').innerHTML = '';
      if (b.dataset.res === 'guiada') { Fluxo.cancelado = false; Fluxo.pratica(a, pl, opts.aoPassar, true); }
      else { const bPrat = $('[data-modo="praticar"]', pl.raiz); if (bPrat) bPrat.click(); rolar($('.palco', pl.raiz)); }
    });
    const bg = $('[data-guiada]');
    if (bg) bg.addEventListener('click', () => {
      Som.iniciar();
      if (Fluxo.ativo && !Fluxo.cancelado && bg.dataset.estado === 'tocando') { Fluxo.parar(); return; }
      Fluxo.cancelado = false; Fluxo.pratica(a, pl, opts.aoPassar);
    });
    if (opts.auto !== false && a.tipo === 'pratica') Fluxo.quandoPuder(() => Fluxo.pratica(a, pl, opts.aoPassar));
    return pl;
  }

  function nivel(v, meta) {
    if (v == null || meta == null) return '';
    return v >= meta ? 'ok' : v >= meta - 10 ? 'warn' : 'bad';
  }
  function mostrarResultado(a, { r, dicas: ds }) {
    const p = a.passa || {};
    const met = [];
    met.push(`<div class="metrica" data-nivel="${nivel(r.acertos, p.acertos)}"><span>Notas certas</span><b>${r.acertos}%</b><span>${r.erros} erro${r.erros === 1 ? '' : 's'} em ${r.eventos}</span></div>`);
    if (r.regularidade != null) met.push(`<div class="metrica" data-nivel="${a.metricas.includes('rubato') ? '' : nivel(r.regularidade, p.regularidade)}"><span>Regularidade do tempo</span><b>${r.regularidade}%</b><span>variação de ±${r.variacao}%</span></div>`);
    if (r.regularidadeE != null) met.push(`<div class="metrica" data-nivel="${nivel(r.regularidadeE, p.regularidadeE)}"><span>Regularidade da esquerda</span><b>${r.regularidadeE}%</b><span>o maestro</span></div>`);
    if (r.reencontro != null) met.push(`<div class="metrica" data-nivel="${nivel(r.reencontro, p.reencontro)}"><span>Reencontro no compasso</span><b>${r.reencontro}%</b><span>${r.reencontros.enc} de ${r.reencontros.tot} compassos</span></div>`);
    if (r.bpm != null) met.push(`<div class="metrica" data-nivel="${p.bpm ? (r.bpm >= p.bpm ? 'ok' : 'warn') : ''}"><span>Seu tempo</span><b>♩ = ${r.bpm}</b><span>${p.bpm ? 'meta ♩ = ' + p.bpm : ''}</span></div>`);
    if (r.buracos != null) {
      const meta = p.legatoMin ?? (p.buracosMax != null && r.ligaduras ? Math.round(100 * (1 - p.buracosMax / r.ligaduras)) : 85);
      const nivel = r.legato == null || r.legato >= meta ? 'ok' : r.legato >= meta - 10 ? 'warn' : 'bad';
      met.push(`<div class="metrica" data-nivel="${nivel}"><span>Legato</span><b>${r.legato == null ? '—' : r.legato + '%'}</b><span>${r.buracos} buraco${r.buracos === 1 ? '' : 's'} em ${r.ligaduras} ligadura${r.ligaduras === 1 ? '' : 's'}${r.embolou ? ' · ' + r.embolou + ' emboladas' : ''} · meta ${meta}%</span></div>`);
    }
    if (r.staccato != null) met.push(`<div class="metrica" data-nivel="${r.staccato >= 70 ? 'ok' : r.staccato >= 50 ? 'warn' : 'bad'}"><span>Staccato curto</span><b>${r.staccato}%</b><span>notas que soltaram cedo</span></div>`);
    if (r.dinamica != null) met.push(`<div class="metrica" data-nivel="${nivel(r.dinamica, p.dinamica)}"><span>Dinâmica</span><b>${r.dinamica}%</b><span>aderência ao desenho</span></div>`);
    if (r.equilibrio != null) met.push(`<div class="metrica" data-nivel="${p.equilibrio != null ? (r.equilibrio >= p.equilibrio ? 'ok' : r.equilibrio >= 0 ? 'warn' : 'bad') : ''}"><span>Melodia × acompanhamento</span><b>${r.equilibrio > 0 ? '+' : ''}${r.equilibrio}%</b><span>direita em relação à esquerda</span></div>`);
    if (r.pedal != null) met.push(`<div class="metrica" data-nivel="${nivel(r.pedal, p.pedal)}"><span>Pedal sincopado</span><b>${r.pedal}%</b><span>${r.pedalTrocas} troca${r.pedalTrocas === 1 ? '' : 's'} recebida${r.pedalTrocas === 1 ? '' : 's'}</span></div>`);
    const linhas = ['D', 'E'].filter(h => [1, 2, 3, 4, 5].some(k => r.forca[h + k] != null)).map(h => {
      const vs = [1, 2, 3, 4, 5].map(k => r.forca[h + k]);
      return `<div class="linha ${h}"><span>${h === 'D' ? 'Mão direita' : 'Mão esquerda'}</span>${vs.map((v, k) => `<div class="col"><i style="height:${v == null ? 0 : Math.round(8 + 52 * v / 127)}px"></i>${v == null ? '—' : v}<span>dedo ${k + 1}</span></div>`).join('')}</div>`;
    }).join('');
    $('#resultado').innerHTML = `<div class="resultado" data-passou="${r.passou}">
      <div class="veredito"><span class="selo">${r.passou ? 'Passou' : 'Ainda não'}</span><h3>${r.passou ? (r.parcial ? 'Trecho dentro da meta. Para concluir a aula, toque do início ao fim.' : (a.textoPassou || 'Aula concluída. Pode seguir para a próxima.')) : 'Falta: ' + esc(r.faltas.join(' · '))}</h3></div>
      <div class="metricas">${met.join('')}</div>
      ${r.linhaDin ? `<div class="linha-tempo"><span class="rotulo">Dinâmica · nota a nota (barra clara = força pedida, barra cheia = o que você tocou)</span>
        <div class="din-grade">${r.linhaDin.map(x => `<div class="din-col" title="Nota ${x.i + 1}: ${esc(x.nome)} · pedido ${x.rot} · tocado ${Math.round(x.tocado * 127)}"><i class="pedido" style="height:${Math.round(100 * x.pedido)}%"></i><i class="tocado" style="height:${Math.round(100 * Math.min(1, x.tocado))}%"></i><span>${x.rot}</span></div>`).join('')}</div>
        <p class="aviso">A meta é a forma da curva, não o volume absoluto: o que importa é o forte ficar acima do fraco na mesma proporção do desenho. Leia os rótulos p, mf, f nas notas que caem e na partitura.</p></div>` : ''}
      ${r.linha ? `<div class="linha-tempo"><span class="rotulo">Linha do tempo · nota a nota (barra para cima = atrasou, para baixo = apressou, vermelho = tecla errada)</span>
        <div class="lt-grade">${r.linha.map(x => { const dev = x.dev; const h = dev == null ? 0 : Math.max(-22, Math.min(22, 22 * Math.log2(dev))); const cls = x.erros ? 'erro' : dev == null ? 'neutro' : dev > 1.35 ? 'tarde' : dev < 0.72 ? 'cedo' : 'ok'; return `<div class="lt-col ${cls}" title="Nota ${x.i + 1}: ${esc(x.nome)}${dev != null ? ` · ${dev > 1 ? '+' : ''}${Math.round((dev - 1) * 100)}%` : ''}${x.erros ? ` · ${x.erros} erro(s)` : ''}"><i style="${h >= 0 ? `height:${h}px;bottom:50%` : `height:${-h}px;top:50%`}"></i><span>${x.i + 1}</span></div>`; }).join('')}</div>
        <p class="aviso">Regularidade mede se o intervalo entre cada nota e a anterior acompanhou o ritmo escrito. Tocar devagar não tira pontos; parar para procurar a tecla, sim.</p></div>` : ''}
      ${linhas ? `<div class="dedos"><span class="rotulo">Força média por dedo (0 a 127)</span>${linhas}</div>` : ''}
      <div><span class="rotulo">O que fazer agora</span><ul class="dicas">${ds.map(d => `<li>${esc(d)}</li>`).join('')}</ul></div>
      <div class="linha-botoes"><button class="btn" type="button" data-res="guiada">↺ Repetir com a aula guiada</button><button class="btn" type="button" data-res="praticar">↺ Praticar de novo</button>${r.passou ? '' : `<button class="btn" type="button" data-concluir="${a.id}" title="Marca a aula como concluída sem a aprovação do site e segue para a próxima">✓ Marcar como concluída e seguir</button>`}</div>
      <p class="aviso">${Nuvem.logado ? 'Salvo neste aparelho e enviado para a nuvem.' : Nuvem.estado === 'sem-config' ? 'Salvo neste aparelho.' : 'Salvo só neste aparelho. Entre na aba Progresso para guardar também na nuvem.'}</p>
    </div>`;
    $('#resultado').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    falarFeedback(r);
  }
  // concluir sem aprovação: o aluno decide que já treinou o bastante; fica registrado como conclusão manual
  function concluirManual(id) {
    const a = AULAS.get(id) || (playerAtual && playerAtual.aula.id === id ? playerAtual.aula : null);
    if (!a) return;
    Fluxo.parar(); Narr.parar();
    const pl = playerAtual && playerAtual.aula.id === id ? playerAtual : null;
    if (pl) { pl.parar(); Player.metro && Player.metro.parar(); }
    estado.status[id] = { concluida: hojeStr(), manual: true }; salvar();
    registrarSessao({ quando: new Date().toISOString(), dia: hojeStr(), aula: id, minutos: 0, maos: 'todas', tempo: Math.round(a.bpm || 0), completa: true, manual: true, r: { passou: true, manual: true, acertos: null } });
    const opts = (pl && pl.opts) || {};
    if (opts.aoResultado) opts.aoResultado({ r: { passou: true, manual: true } });
    if (opts.aoPassar) opts.aoPassar(); else location.hash = 'curso';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-concluir]'); if (!b) return;
    if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirmar: concluir sem aprovação →'; setTimeout(() => { if (b.isConnected) { b.dataset.ok = ''; b.textContent = '✓ Marcar como concluída e seguir'; } }, 6000); return; }
    concluirManual(b.dataset.concluir);
  });
  function falarFeedback(r) {
    if (estado.prefs.feedbackFalado === false) return;
    const cat = r.passou ? (r.parcial ? 'parcial' : 'passou') : (['acertos', 'regularidade', 'bpm', 'buracos', 'dinamica', 'equilibrio', 'pedal'].find(k => r.faltas.some(f => f.startsWith({ acertos: 'notas certas', regularidade: 'regularidade', bpm: 'tempo', buracos: 'legato', dinamica: 'dinâmica', equilibrio: 'melodia', pedal: 'trocas de pedal' }[k]))) || 'acertos');
    Narr.parar();
    Fluxo.feedbackAtual = Fluxo.falar('feedback-' + cat, (C.feedback && C.feedback[cat]) || '').catch(() => {});
  }

  function historicoAula(id) {
    const ss = estado.sessoes.filter(s => s.aula === id && s.r).slice(-6).reverse();
    if (!ss.length) return '';
    return `<div style="display:grid;gap:10px"><h3>Suas últimas tentativas</h3><div class="tabela-wrap"><table>
      <thead><tr><th>Quando</th><th>Mãos</th><th>Tempo</th><th>Certas</th><th>Regularidade</th><th>Legato</th><th></th></tr></thead>
      <tbody>${ss.map(s => `<tr><td>${new Date(s.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
        <td>${{ todas: 'ambas', D: 'direita', E: 'esquerda' }[s.maos] || '—'}</td><td class="num">♩ = ${s.r.bpm ?? '—'}</td><td class="num">${s.r.acertos == null ? '—' : s.r.acertos + '%'}</td>
        <td class="num">${s.r.regularidade ?? '—'}%</td><td class="num">${s.r.buracos ?? '—'}</td><td>${s.r.manual ? '<span class="chip">concluída por você</span>' : s.r.passou ? '<span class="chip ok">passou</span>' : ''}</td></tr>`).join('')}</tbody>
    </table></div></div>`;
  }

  function relatorio() {
    const hoje = new Date();
    const limite = new Date(hoje); limite.setDate(limite.getDate() - 6);
    const lim = hojeStr(limite);
    const sem = estado.sessoes.filter(s => s.dia >= lim);
    const dias = new Set(sem.map(s => s.dia));
    const min = Math.round(sem.reduce((a, s) => a + (s.minutos || 0), 0));
    const concl = ORDEM.filter(id => statusAula(id) === 'ok').map(idTexto);
    const linhas = [
      `Relatório do Curso Chopin · ${hojeStr()}`,
      `Últimos 7 dias: ${dias.size} dia(s) de prática, ${min} min, ${sem.length} sessão(ões).`,
      `Aulas concluídas: ${concl.length ? concl.join(', ') : 'nenhuma ainda'}.`,
      `Próxima aula: ${idTexto(proximaAula())}.`,
      ...musicasVisiveis().map(m => { const { feitas, total, prox } = progressoMusica(m); return `Música "${m.titulo}": ${feitas} de ${total} etapas${prox ? ` (próxima: ${prox.titulo})` : ''}; ${m.config.nivel === 'simples' ? 'simplificado' : 'completo'}, partes de ${m.config.tamanho} compassos.`; }),
      '', 'Últimas sessões avaliadas:'
    ];
    estado.sessoes.filter(s => s.r).slice(-12).forEach(s => {
      const r = s.r;
      const f = r.forca || {};
      const forca = ['D', 'E'].map(h => [1, 2, 3, 4, 5].some(k => f[h + k] != null) ? `${h === 'D' ? 'MD' : 'ME'} ${[1, 2, 3, 4, 5].map(k => `${k}:${f[h + k] ?? '-'}`).join(' ')}` : '').filter(Boolean).join(' | ');
      const onde = r.ondeBuracos ? Object.entries(r.ondeBuracos).map(([k, v]) => `${k}×${v}`).join(', ') : '';
      linhas.push(`- ${s.dia} · ${rotuloAula(s.aula)} (${{ todas: 'ambas', D: 'MD', E: 'ME' }[s.maos] || '-'}, tempo pedido ♩=${s.tempo}) · certas ${r.acertos == null ? 'concluída manualmente' : r.acertos + '%'} · regularidade ${r.regularidade ?? '-'}% · ♩=${r.bpm ?? '-'}`
        + (r.buracos != null ? ` · legato: ${r.buracos} buraco(s)${onde ? ' [' + onde + ']' : ''}` : '')
        + (r.staccato != null ? ` · staccato curto ${r.staccato}%` : '')
        + (r.dinamica != null ? ` · dinâmica ${r.dinamica}%` : '')
        + (forca ? ` · força ${forca}` : '') + (r.passou ? ' · PASSOU' : ''));
    });
    if (!estado.sessoes.some(s => s.r)) linhas.push('(nenhuma ainda)');
    return linhas.join('\n');
  }

  function renderProgresso() {
    const el = $('#vista-progresso');
    const dias = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); dias.push(hojeStr(d)); }
    const porDia = new Map(dias.map(d => [d, 0]));
    estado.sessoes.forEach(s => { if (porDia.has(s.dia)) porDia.set(s.dia, porDia.get(s.dia) + (s.minutos || 0)); });
    const maxMin = Math.max(45, ...porDia.values());
    let seq = 0;
    for (let i = dias.length - 1; i >= 0; i--) { if (porDia.get(dias[i]) > 0) seq++; else if (i !== dias.length - 1) break; }
    const sem = dias.slice(-7).reduce((a, d) => a + porDia.get(d), 0);
    const concl = ORDEM.filter(id => statusAula(id) === 'ok').length;
    const metaY = 100 - (30 / maxMin) * 100;
    el.innerHTML = `<div style="display:grid;gap:28px">
      <div class="aula-cab"><span class="rotulo">Seu acompanhamento</span><h1>Progresso</h1>
        <p class="texto suave">Cada exercício fica salvo neste aparelho e, com a nuvem ligada, também na sua conta. Para eu acompanhar e ajustar o curso, copie o relatório e cole na nossa conversa.</p></div>
      <div id="nuvem"></div>
      <div class="resumo">
        <div><b>${Math.round(sem)}</b><span>minutos nos últimos 7 dias</span></div>
        <div><b>${seq}</b><span>dia${seq === 1 ? '' : 's'} seguido${seq === 1 ? '' : 's'} praticando</span></div>
        <div><b>${concl}<span style="font-size:1rem;color:var(--muted)"> / ${ORDEM.length}</span></b><span>aulas prontas concluídas</span></div>
        <div><b>${estado.sessoes.filter(s => s.r).length}</b><span>exercícios avaliados</span></div>
      </div>
      <div class="grafico">
        <span class="rotulo">Minutos por dia · linha tracejada = 30 min</span>
        <div class="barras">
          <div class="meta-linha" style="top:${metaY}%"></div>
          ${dias.map(d => { const v = porDia.get(d); const hpc = (v / maxMin) * 100; return `<div class="b ${d === hojeStr() ? 'hoje' : ''}" style="--h:${hpc}%"><i style="height:${hpc}%"></i>${v ? `<em>${Math.round(v)}</em>` : ''}</div>`; }).join('')}
        </div>
        <div class="dias">${dias.map(d => `<span>${d.slice(8)}/${d.slice(5, 7)}</span>`).join('')}</div>
      </div>
      <div style="display:grid;gap:10px"><h2>Níveis</h2>
        <div class="niveis-prog">${(C.niveis || []).map(nv => { const ids = C.aulas.filter(a => C.modulos.some(m => m.n === a.modulo && (m.nivel || 0) === nv.n)).map(a => a.id); const ok = ids.filter(id => statusAula(id) === 'ok').length; return `<div class="nivel-prog"><div class="cab"><b>Nível ${nv.n} · ${esc(nv.titulo.split(':')[0])}</b><span class="mono">${ok} / ${ids.length}${provaDe(nv.n) ? (provaPassada(nv.n) ? ' · prova aprovada' : ok === ids.length ? ' · prova pendente' : '') : ''}</span></div><div class="barra-prog" aria-hidden="true"><div style="width:${ids.length ? Math.round(100 * ok / ids.length) : 0}%"></div></div></div>`; }).join('')}</div>
      </div>
      <div style="display:grid;gap:10px"><h2>Aulas</h2>
        <div class="tabela-wrap"><table>
          <thead><tr><th>Aula</th><th>Status</th><th>Melhor regularidade</th><th>Melhor tempo</th><th>Minutos</th></tr></thead>
          <tbody>${C.aulas.map(a => {
            const ss = estado.sessoes.filter(s => s.aula === a.id);
            const av = ss.filter(s => s.r);
            const melhorReg = av.length ? Math.max(...av.map(s => s.r.regularidade ?? 0)) : null;
            const melhorBpm = av.length ? Math.max(...av.map(s => s.r.bpm ?? 0)) : null;
            const min = Math.round(ss.reduce((x, s) => x + (s.minutos || 0), 0));
            return `<tr><td><a href="#aula-${a.id}">${idTexto(a.id)} ${esc(a.titulo)}</a></td><td>${chipStatus(a.id) || '<span class="suave">—</span>'}</td>
              <td class="num">${melhorReg != null ? melhorReg + '%' : '—'}</td><td class="num">${melhorBpm ? '♩ = ' + melhorBpm : '—'}</td><td class="num">${min || '—'}</td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </div>
      ${musicasVisiveis().length ? `<div style="display:grid;gap:10px"><h2>Músicas</h2>
        <div class="tabela-wrap"><table>
          <thead><tr><th>Música</th><th>Etapas</th><th>Próxima</th><th>Minutos</th></tr></thead>
          <tbody>${musicasVisiveis().map(m => {
            const { feitas, total, prox } = progressoMusica(m);
            const min = Math.round(estado.sessoes.filter(s => s.aula.startsWith('m:' + m.id + ':')).reduce((x, s) => x + (s.minutos || 0), 0));
            return `<tr><td><a href="#musica-${esc(m.id)}">${esc(m.titulo)}</a></td><td class="num">${feitas} / ${total}</td><td>${prox ? esc(prox.titulo) : '—'}</td><td class="num">${min || '—'}</td></tr>`;
          }).join('')}</tbody>
        </table></div></div>` : ''}
      <div style="display:grid;gap:10px">
        <h2>Relatório para o Claude</h2>
        <p class="texto suave">Cole este texto na conversa a cada semana. Com ele eu ajusto tempos, escolho o que revisar e preparo os próximos módulos para os seus pontos fracos.</p>
        <textarea id="relatorio" readonly>${esc(relatorio())}</textarea>
        <div class="linha-botoes"><button class="btn primario" type="button" id="copiar-rel">Copiar relatório</button><span class="aviso" id="copiar-msg" aria-live="polite"></span></div>
      </div>
      <div style="display:grid;gap:10px">
        <h2>Backup manual</h2>
        <p class="texto suave">Uma cópia extra em texto, para guardar numa nota ou levar para outro aparelho. Com a nuvem ligada, você não precisa disso no dia a dia.</p>
        <textarea id="backup" placeholder="Cole aqui um backup para restaurar"></textarea>
        <div class="linha-botoes">
          <button class="btn" type="button" id="copiar-backup">Copiar backup</button>
          <button class="btn" type="button" id="restaurar">Restaurar do texto colado</button>
          <span class="aviso" id="backup-msg" aria-live="polite"></span>
        </div>
      </div>
    </div>`;
    const copiar = (texto, msgEl, campo) => {
      const ok = () => { msgEl.textContent = 'Copiado.'; };
      const falha = () => { if (campo) { campo.focus(); campo.select(); } msgEl.textContent = 'Selecionei o texto: use Copiar do sistema.'; };
      try { navigator.clipboard.writeText(texto).then(ok, falha); } catch (e) { falha(); }
    };
    renderNuvem();
    $('#copiar-rel').addEventListener('click', () => copiar($('#relatorio').value, $('#copiar-msg'), $('#relatorio')));
    $('#copiar-backup').addEventListener('click', () => {
      const t = JSON.stringify({ v: 1, sessoes: estado.sessoes, status: estado.status });
      $('#backup').value = t; copiar(t, $('#backup-msg'), $('#backup'));
    });
    $('#restaurar').addEventListener('click', () => {
      try {
        const d = JSON.parse($('#backup').value);
        if (!Array.isArray(d.sessoes) || typeof d.status !== 'object') throw new Error('formato');
        const chave = s => s.quando + s.aula;
        const vistos = new Set(estado.sessoes.map(chave));
        d.sessoes.forEach(s => { if (!vistos.has(chave(s))) estado.sessoes.push(Object.assign({}, s, { sync: false })); });
        estado.sessoes.sort((a, b) => a.quando.localeCompare(b.quando));
        Object.assign(estado.status, d.status);
        salvar(); renderProgresso(); Nuvem.agendar();
        $('#backup-msg').textContent = 'Backup juntado ao progresso deste aparelho.';
      } catch (e) {
        $('#backup-msg').textContent = 'Não reconheci esse texto. Cole o backup inteiro, do primeiro { ao último }.';
      }
    });
  }


  function renderNuvem() {
    const el = $('#nuvem'); if (!el) return;
    const N = Nuvem;
    const hora = N.ultima ? new Date(N.ultima).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
    const pend = estado.sessoes.filter(s => !s.sync).length;
    let corpo = '';
    if (N.estado === 'sem-config') {
      corpo = `<p><b>A nuvem ainda não está configurada.</b> Por enquanto, seus dados ficam só neste aparelho. Use o backup manual no fim da página.</p>`;
    } else if (!N.logado) {
      corpo = `
        <p><b>Seus dados estão só neste aparelho.</b> Entre na sua conta para guardar cada exercício na nuvem. Se o app for apagado ou o iPad trocado, é só entrar de novo.</p>
        <form class="form-conta" id="form-conta">
          <label class="campo" for="email">E-mail <input id="email" class="entrada" type="email" autocomplete="username" required value="${esc(N.email)}"></label>
          <label class="campo" for="senha">Senha <input id="senha" class="entrada" type="password" autocomplete="current-password" minlength="6" required></label>
          <div class="linha-botoes"><button class="btn primario" type="submit">Entrar</button><button class="btn" type="button" id="criar-conta">Criar conta</button></div>
        </form>`;
    } else {
      const txt = N.estado === 'sincronizando' ? 'Sincronizando…'
        : N.estado === 'erro' ? esc(N.erro)
        : `Tudo salvo na nuvem${hora ? ' · última sincronização ' + hora : ''}.`;
      corpo = `<p>Conectado como <b>${esc(N.usuario.email || N.email)}</b>.</p>
        <p class="${N.estado === 'erro' ? '' : 'suave'}">${txt}${pend && N.estado !== 'sincronizando' ? ` ${pend} exercício(s) esperando envio.` : ''}</p>
        <div class="linha-botoes"><button class="btn" type="button" id="sincronizar" ${N.estado === 'sincronizando' ? 'disabled' : ''}>Sincronizar agora</button><button class="btn" type="button" id="sair">Sair</button></div>`;
    }
    el.innerHTML = `<div class="nuvem" data-estado="${N.logado ? (N.estado === 'erro' ? 'erro' : 'ok') : 'fora'}">
      <span class="rotulo">Seus dados</span>${corpo}<p class="aviso" id="nuvem-msg" aria-live="polite">${!N.logado && N.estado === 'erro' ? esc(N.erro) : ''}</p></div>`;
    const msg = $('#nuvem-msg');
    const ocupar = (form, sim) => $$('button, input', form).forEach(x => { x.disabled = sim; });
    const fc = $('#form-conta');
    if (fc) {
      const agir = async criar => {
        if (!fc.reportValidity()) return;
        ocupar(fc, true); msg.textContent = criar ? 'Criando a conta…' : 'Entrando…';
        try {
          if (criar) await N.criarConta($('#email').value, $('#senha').value); else await N.entrar($('#email').value, $('#senha').value);
          renderProgresso();
        } catch (e) {
          ocupar(fc, false);
          msg.textContent = e && e.message === 'CONFIRMACAO_LIGADA'
            ? 'A conta foi criada, mas a confirmação por e-mail está ligada no Supabase. Desligue em Authentication → Sign In / Providers → Email → "Confirm email", apague o usuário em Authentication → Users e crie a conta de novo.'
            : N.traduzir(e);
        }
      };
      fc.addEventListener('submit', ev => { ev.preventDefault(); agir(false); });
      $('#criar-conta').addEventListener('click', () => agir(true));
    }
    const sy = $('#sincronizar'); if (sy) sy.addEventListener('click', () => N.sincronizar(true));
    const sa = $('#sair'); if (sa) sa.addEventListener('click', async () => { await N.sair(); renderNuvem(); });
  }
  document.addEventListener('musicas-mudaram', () => {
    const v = $('#vista-musicas');
    if (!v || v.hidden || $('#form-musica') || (playerAtual && playerAtual.tocando)) return;
    const h = location.hash.slice(1);
    if (h === 'musicas') renderMusicas();
    else if (h.startsWith('musica-') && !acharMusica(h.slice(7))) renderMusica(h.slice(7));
  });
  document.addEventListener('nuvem-estado', () => {
    if ($('#vista-progresso').hidden) return;
    const foco = document.activeElement;
    if (foco && foco.closest && foco.closest('#nuvem') && foco.tagName === 'INPUT') return; // não apaga o que está sendo digitado
    renderNuvem();
  });



  /* ------------------------------------------------------------ dedilhado automático (sugestão)
     Programação dinâmica sobre os dedos possíveis de cada nota/acorde. O custo mede o conforto
     entre dedos vizinhos (distâncias confortáveis, inspiradas em Parncutt et al.) e aplica
     preferências do método de Chopin: dedos longos (2, 3, 4) nas teclas pretas, polegar nas brancas,
     passagem do polegar por baixo em vez de cruzar outros dedos. */
  // [mínimo prático, mínimo confortável, mínimo relaxado, máximo relaxado, máximo confortável, máximo prático]
  const VAOS = {
    '1-2': [-5, -3, 1, 5, 8, 10], '1-3': [-4, -2, 3, 7, 10, 12], '1-4': [-3, -1, 5, 9, 12, 14], '1-5': [-1, 1, 7, 10, 13, 15],
    '2-3': [1, 1, 1, 2, 3, 5], '2-4': [1, 1, 3, 4, 5, 7], '2-5': [2, 2, 5, 6, 8, 10],
    '3-4': [1, 1, 1, 2, 2, 4], '3-5': [1, 1, 3, 4, 5, 7], '4-5': [1, 1, 1, 2, 3, 5]
  };
  function custoPar(f1, f2, d) {
    // d: distância em semitons na direção "natural" da mão (positiva = rumo ao mindinho)
    if (f1 === f2) return d === 0 ? 0 : Math.abs(d) <= 4 ? 12 : 2 + 0.3 * Math.abs(d); // mesmo dedo: ruim em notas vizinhas, normal ao mudar de posição
    const inverte = f1 > f2;
    const [a, b] = inverte ? [f2, f1] : [f1, f2];
    let v = VAOS[a + '-' + b];
    if (inverte) v = v.map(x => -x).reverse();
    const [minP, minC, minR, maxR, maxC, maxP] = v;
    let c = 0;
    const passagem = a === 1 && ((f1 !== 1 && f2 === 1 && d > 0) || (f1 === 1 && d < 0)); // polegar por baixo / dedo por cima do polegar
    if (d < minR) c += d >= minC ? (minR - d) : d >= minP ? (minR - minC) + 2 * (minC - d) : 20 + 3 * (minP - d);
    if (d > maxR) c += d <= maxC ? (d - maxR) : d <= maxP ? (maxC - maxR) + 2 * (d - maxC) : 20 + 3 * (d - maxP);
    // cruzamentos: polegar por baixo / dedo por cima do polegar são normais; outros cruzamentos não
    if (a !== 1 && ((!inverte && d < 0) || (inverte && d > 0))) c += 12;
    if (passagem) c = c * 0.6 + 1;
    return c;
  }
  function custoDedo(f, m) {
    const preta = ehPreta(m);
    if (preta && f === 1) return 7;      // polegar na preta: evitar
    if (preta && f === 5) return 1.5;
    if (preta && f >= 2 && f <= 4) return -0.3; // dedos longos nas pretas (Chopin)
    return 0;
  }
  function combinacoes(k) {
    const out = [];
    const rec = (ini, atual) => { if (atual.length === k) { out.push(atual.slice()); return; } for (let f = ini; f <= 5; f++) { atual.push(f); rec(f + 1, atual); atual.pop(); } };
    rec(1, []);
    return out;
  }
  const COMB = [null, combinacoes(1), combinacoes(2), combinacoes(3), combinacoes(4), combinacoes(5)];
  function dedilhar(notas, h) {
    if (!notas.length) return notas;
    const q = m => (h === 'D' ? m : -m); // espelha a mão esquerda: tudo vira "rumo ao mindinho = q maior"
    const grupos = [];
    const porT = new Map();
    notas.forEach(n => { const k = n.t.toFixed(3); if (!porT.has(k)) { porT.set(k, []); grupos.push({ t: n.t, notas: porT.get(k) }); } porT.get(k).push(n); });
    grupos.sort((a, b) => a.t - b.t);
    grupos.forEach(g => { g.notas.sort((a, b) => q(a.m) - q(b.m)); g.cands = COMB[Math.min(5, g.notas.length)]; g.fim = Math.max(...g.notas.map(n => n.t + n.d)); });
    const interno = (g, c) => {
      let s = 0;
      for (let i = 0; i < c.length; i++) s += custoDedo(c[i], g.notas[i].m);
      for (let i = 0; i + 1 < c.length; i++) s += custoPar(c[i], c[i + 1], q(g.notas[i + 1].m) - q(g.notas[i].m)) * 0.8;
      return s;
    };
    let ant = grupos[0].cands.map(c => ({ custo: interno(grupos[0], c), de: -1 }));
    const tabela = [ant];
    for (let i = 1; i < grupos.length; i++) {
      const gp = grupos[i - 1], g = grupos[i];
      const pausa = g.t - gp.fim >= 1.5; // pausa longa: a mão pode se reposicionar à vontade
      const atual = g.cands.map(c => {
        const base = interno(g, c);
        let melhor = Infinity, de = 0;
        gp.cands.forEach((cp, j) => {
          let t = ant[j].custo + base;
          if (!pausa) {
            // transição entre as notas mais próximas do polegar (âncora da posição) e entre as mais externas
            t += custoPar(cp[0], c[0], q(g.notas[0].m) - q(gp.notas[0].m));
            if (c.length > 1 || cp.length > 1) t += 0.15 * custoPar(cp[cp.length - 1], c[c.length - 1], q(g.notas[g.notas.length - 1].m) - q(gp.notas[gp.notas.length - 1].m));
          }
          if (t < melhor) { melhor = t; de = j; }
        });
        return { custo: melhor, de };
      });
      tabela.push(atual); ant = atual;
    }
    let j = ant.reduce((mi, x, i) => (x.custo < ant[mi].custo ? i : mi), 0);
    for (let i = grupos.length - 1; i >= 0; i--) {
      const c = grupos[i].cands[j];
      grupos[i].notas.forEach((n, k) => { n.f = k < c.length ? c[k] : null; });
      j = tabela[i][j].de;
    }
    return notas;
  }

  /* ------------------------------------------------------------ músicas (MIDI importado pelo aluno) */
  const FAMILIAS_GM = ['Piano', 'Percussão melódica', 'Órgão', 'Violão/guitarra', 'Baixo', 'Cordas', 'Cordas', 'Metais', 'Palhetas', 'Flautas', 'Sintetizador', 'Sintetizador', 'Efeitos', 'Étnico', 'Percussão', 'Efeitos'];
  const NOMES_BEMOL = ['Dó', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fá', 'Sol♭', 'Sol', 'Lá♭', 'Lá', 'Si♭', 'Si'];
  const LETRAS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], LETRAS_BEMOL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const novoId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const musicasVisiveis = () => estado.musicas.filter(m => !m.removida && m.midi);
  const acharMusica = id => estado.musicas.find(m => m.id === id && !m.removida && m.midi);
  // pedidos de vídeo: uma música ainda sem MIDI, com {pedido: {url, estado}}; o Mac atende a fila e devolve o MIDI
  const pedidosVisiveis = () => estado.musicas.filter(m => !m.removida && !m.midi && m.pedido);
  const URL_VIDEO = /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com\/(watch\?.*v=|shorts\/|live\/)|youtu\.be\/)[\w-]{6,}/i;
  function concluirPedidos() {
    let n = 0;
    for (const m of estado.musicas) {
      const p = m.pedido; if (!p || m.midi || m.removida || p.estado !== 'pronto' || !p.midi_b64) continue;
      try {
        const bin = Uint8Array.from(atob(p.midi_b64), c => c.charCodeAt(0));
        const midi = lerMidi(bin.buffer, (p.titulo || m.titulo) + '.mid');
        m.midi = midi; m.config = Object.assign(configPadrao(midi), { nivel: 'completo' });
        m.titulo = p.titulo || midi.titulo || m.titulo;
        p.estado = 'importado'; p.importado = new Date().toISOString();
      } catch (e) {
        p.estado = 'erro'; p.erro = 'O MIDI gerado não pôde ser lido: ' + ((e && e.message) || e);
      }
      delete p.midi_b64; m.atualizado_em = new Date().toISOString(); m.sync = false; n++;
    }
    if (n) { cachePlanos.clear(); salvar(); }
    return n;
  }

  function lerMidi(buf, nomeArquivo) {
    const d = new DataView(buf), tam = buf.byteLength;
    let p = 0;
    const txt = (ini, n) => { let s = ''; for (let i = 0; i < n && ini + i < tam; i++) s += String.fromCharCode(d.getUint8(ini + i)); return s; };
    if (tam < 14 || txt(0, 4) !== 'MThd') throw new Error('nao-midi');
    const hlen = d.getUint32(4), formato = d.getUint16(8), ntr = d.getUint16(10), div = d.getUint16(12);
    if (div & 0x8000) throw new Error('smpte');
    p = 8 + hlen;
    const dec = bytes => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder('latin1').decode(bytes); } };
    const fontes = new Map(), tempos = [];
    let num = null, den = null, tom = null, tituloTrilha0 = '', ultimoTick = 0;
    for (let t = 0; t < ntr && p + 8 <= tam; t++) {
      const id = txt(p, 4), len = d.getUint32(p + 4);
      p += 8;
      const fim = Math.min(p + len, tam);
      if (id !== 'MTrk') { p = fim; continue; }
      let tick = 0, status = 0, nomeTrilha = '';
      const abertas = new Map(), programa = {};
      const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v * 128) + (b & 0x7f); } while ((b & 0x80) && p < fim); return v; };
      const chaveFonte = ch => (formato === 0 ? 0 : t) + ':' + ch;
      const fonte = ch => {
        const k = chaveFonte(ch);
        if (!fontes.has(k)) fontes.set(k, { chave: k, trilha: formato === 0 ? 0 : t, canal: ch, nome: '', programa: null, notas: [] });
        return fontes.get(k);
      };
      while (p < fim) {
        tick += vlq();
        if (p >= fim) break;
        let b = d.getUint8(p);
        if (b < 0x80) { if (!status) { p++; continue; } b = status; } else { p++; if (b < 0xF0) status = b; }
        if (b === 0xFF) {
          const tipo = d.getUint8(p++); const l = vlq(); const ini = p;
          if (tipo === 0x03) nomeTrilha = dec(new Uint8Array(buf, ini, Math.min(l, fim - ini))).trim();
          else if (tipo === 0x51 && l >= 3) tempos.push({ tick, bpm: 60000000 / ((d.getUint8(ini) << 16) | (d.getUint8(ini + 1) << 8) | d.getUint8(ini + 2)) });
          else if (tipo === 0x58 && l >= 2 && num == null) { num = d.getUint8(ini); den = 2 ** d.getUint8(ini + 1); }
          else if (tipo === 0x59 && l >= 1 && tom == null) tom = d.getInt8(ini);
          p = ini + l; continue;
        }
        if (b === 0xF0 || b === 0xF7) { const l = vlq(); p += l; status = 0; continue; }
        const cmd = b & 0xF0, ch = b & 0x0F;
        const a1 = d.getUint8(p++);
        const a2 = (cmd === 0xC0 || cmd === 0xD0) ? 0 : d.getUint8(p++);
        if (cmd === 0x90 && a2 > 0) {
          const k = ch * 128 + a1;
          if (!abertas.has(k)) abertas.set(k, []);
          abertas.get(k).push({ tick, vel: a2 });
        } else if (cmd === 0x80 || (cmd === 0x90 && a2 === 0)) {
          const pilha = abertas.get(ch * 128 + a1);
          if (pilha && pilha.length) { const o = pilha.shift(); fonte(ch).notas.push([o.tick, Math.max(1, tick - o.tick), a1, o.vel]); }
        } else if (cmd === 0xC0 && programa[ch] == null) programa[ch] = a1;
      }
      for (const [k, pilha] of abertas) for (const o of pilha) fonte(Math.floor(k / 128)).notas.push([o.tick, Math.max(1, tick - o.tick), k % 128, o.vel]);
      ultimoTick = Math.max(ultimoTick, tick);
      for (const f of fontes.values()) {
        if (f.trilha !== (formato === 0 ? 0 : t)) continue;
        if (formato !== 0 && !f.nome) f.nome = nomeTrilha;
        if (f.programa == null && programa[f.canal] != null) f.programa = programa[f.canal];
      }
      if (t === 0) tituloTrilha0 = nomeTrilha;
      p = fim;
    }
    // andamento: média ponderada pela duração de cada trecho
    tempos.sort((a, b) => a.tick - b.tick);
    let bpm = 120;
    if (tempos.length === 1) bpm = tempos[0].bpm;
    else if (tempos.length > 1) {
      let soma = 0, peso = 0;
      tempos.forEach((tp, i) => { const ate = i + 1 < tempos.length ? tempos[i + 1].tick : Math.max(ultimoTick, tp.tick + 1); const w = Math.max(0, ate - tp.tick); soma += tp.bpm * w; peso += w; });
      bpm = peso ? soma / peso : tempos[0].bpm;
    }
    const lista = [...fontes.values()].filter(f => f.notas.length && f.canal !== 9);
    lista.forEach(f => f.notas.sort((a, b) => a[0] - b[0] || a[2] - b[2]));
    if (!lista.length) throw new Error('sem-notas');
    const limpo = s => s && !/^(untitled|sem título|track ?\d*)$/i.test(s) ? s : '';
    const doArquivo = (nomeArquivo || '').replace(/\.(mid|midi)$/i, '').replace(/[-_]+/g, ' ').trim();
    return {
      div, bpm: Math.round(bpm * 10) / 10, num: num || 4, den: den || 4, tom: tom ?? 0,
      titulo: (formato === 0 ? limpo(tituloTrilha0) : limpo(tituloTrilha0)) || doArquivo || 'Música',
      fontes: lista.map(({ chave, nome, canal, programa, notas }) => ({ chave, nome, canal, programa, notas }))
    };
  }

  function rotuloFonte(f) {
    const inst = f.programa == null ? 'Piano' : FAMILIAS_GM[f.programa >> 3];
    const lo = Math.min(...f.notas.map(n => n[2])), hi = Math.max(...f.notas.map(n => n[2]));
    return `${f.nome ? f.nome + ' · ' : ''}${inst}, canal ${f.canal + 1} · ${f.notas.length} notas · ${nomeMidi(lo)}–${nomeMidi(hi)}`;
  }
  function opcoesFontes(midi) {
    const ops = [{ v: '', t: 'Nenhuma' }];
    midi.fontes.forEach(f => {
      ops.push({ v: f.chave, t: rotuloFonte(f) });
      const alto = f.notas.filter(n => n[2] >= 60).length;
      if (alto && alto < f.notas.length) {
        ops.push({ v: f.chave + '|alto', t: `${rotuloFonte(f).split(' · ')[0]} — só do Dó central para cima` });
        ops.push({ v: f.chave + '|baixo', t: `${rotuloFonte(f).split(' · ')[0]} — só abaixo do Dó central` });
      }
    });
    return ops;
  }
  function configPadrao(midi) {
    const base = { nivel: 'simples', tamanho: 4 };
    const media = f => f.notas.reduce((a, n) => a + n[2], 0) / f.notas.length;
    const pianos = midi.fontes.filter(f => (f.programa ?? 0) < 8).sort((a, b) => b.notas.length - a.notas.length);
    const altos = f => f.notas.filter(n => n[2] >= 60).length;
    // um piano que sozinho cobre as duas mãos: divide no Dó central
    for (const f of pianos) if (f.notas.length >= 24 && altos(f) >= 8 && f.notas.length - altos(f) >= 8 && !pianos.some(g => g !== f && g.notas.length >= 8)) return { ...base, md: f.chave + '|alto', me: f.chave + '|baixo' };
    // piano em duas trilhas (uma por mão)
    const pAlto = pianos.find(f => media(f) >= 60 && f.notas.length >= 8), pBaixo = pianos.find(f => media(f) < 60 && f.notas.length >= 8);
    if (pAlto && pBaixo) return { ...base, md: pAlto.chave, me: pBaixo.chave };
    const uteis = midi.fontes.filter(f => f.notas.length >= 8).sort((a, b) => media(b) - media(a));
    if (!uteis.length) return { ...base, md: midi.fontes[0].chave, me: '' };
    if (uteis.length === 1) return media(uteis[0]) >= 60 ? { ...base, md: uteis[0].chave, me: '' } : { ...base, md: '', me: uteis[0].chave };
    return { ...base, md: uteis[0].chave, me: uteis[uteis.length - 1].chave };
  }

  function quantizar(tick, div) {
    let melhor = tick, dist = Infinity;
    for (const g of [div / 4, div / 3, div / 6]) { const q = Math.round(tick / g) * g; const dd = Math.abs(q - tick); if (dd < dist - 1e-9) { dist = dd; melhor = q; } }
    return melhor;
  }
  function notasDaMao(musica, sel, h) {
    if (!sel) return [];
    const { midi, config } = musica;
    const [chave, corte] = sel.split('|');
    const f = midi.fontes.find(x => x.chave === chave);
    if (!f) return [];
    const div = midi.div;
    let ns = f.notas.filter(n => !corte || (corte === 'alto' ? n[2] >= 60 : n[2] < 60)).map(n => {
      const ini = quantizar(n[0], div);
      return { ini, fim: Math.max(ini + div / 6, quantizar(n[0] + n[1], div)), m: n[2], vel: n[3] };
    });
    const vistos = new Set();
    ns = ns.filter(n => { const k = n.ini + ':' + n.m; if (vistos.has(k)) return false; vistos.add(k); return true; });
    ns.sort((a, b) => a.ini - b.ini || a.m - b.m);
    if (config.nivel === 'simples') {
      const porIni = new Map();
      ns.forEach(n => { const g = porIni.get(n.ini); if (!g || (h === 'D' ? n.m > g.m : n.m < g.m)) porIni.set(n.ini, n); });
      ns = [...porIni.values()].sort((a, b) => a.ini - b.ini);
      for (let i = 0; i < ns.length - 1; i++) if (ns[i].fim > ns[i + 1].ini) ns[i].fim = ns[i + 1].ini;
    }
    const nomes = (midi.tom ?? 0) < 0 ? NOMES_BEMOL : NOMES;
    return ns.map(n => ({ t: +(n.ini / div).toFixed(4), d: +Math.max(0.1, (n.fim - n.ini) / div).toFixed(4), m: n.m, f: null, h, v: +(n.vel / 127).toFixed(3), a: 'leg', n: nomes[n.m % 12] }));
  }
  function hashCurto(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

  const cachePlanos = new Map();
  function planoMusica(musica) {
    const chaveCache = musica.id + '|' + musica.atualizado_em;
    if (cachePlanos.has(chaveCache)) return cachePlanos.get(chaveCache);
    const { midi, config } = musica;
    const cb = midi.num * 4 / midi.den;
    const md = dedilhar(notasDaMao(musica, config.md, 'D'), 'D'), me = dedilhar(notasDaMao(musica, config.me, 'E'), 'E');
    const todas = md.concat(me);
    const plano = { cb, md, me, sig: hashCurto(['v2', config.md, config.me, config.nivel, config.tamanho].join('/')), partes: [], etapas: [], compassos: 0 };
    if (todas.length) {
      const c0 = Math.floor(Math.min(...todas.map(n => n.t)) / cb + 1e-6);
      const c1 = Math.floor(Math.max(...todas.map(n => n.t)) / cb + 1e-6);
      plano.compassos = c1 - c0 + 1;
      // partes com notas suficientes para treinar: junta compassos até ter pelo menos MIN notas (até 3× o tamanho)
      const conta = (lista, ini, fim) => lista.filter(n => n.t >= ini * cb - 1e-6 && n.t < fim * cb - 1e-6).length;
      const MIN = 12, MAXB = config.tamanho * 3;
      for (let c = c0, k = 1; c <= c1; k++) {
        let fim = Math.min(c + config.tamanho, c1 + 1);
        while (fim <= c1 && fim - c < MAXB && conta(md, c, fim) + conta(me, c, fim) < MIN) fim++;
        const nD = conta(md, c, fim), nE = conta(me, c, fim);
        plano.partes.push({ k, ini: c, fim, D: nD > 0, E: nE > 0, nD, nE });
        c = fim;
      }
      // última parte magra: funde com a anterior
      if (plano.partes.length > 1) {
        const u = plano.partes[plano.partes.length - 1], a = plano.partes[plano.partes.length - 2];
        if (u.nD + u.nE < MIN) { a.fim = u.fim; a.nD += u.nD; a.nE += u.nE; a.D = a.nD > 0; a.E = a.nE > 0; plano.partes.pop(); }
      }
      const P = plano.partes;
      const add = (chave, titulo, tipo, de, ate, grupo) => plano.etapas.push({ chave, titulo, tipo, de, ate, grupo });
      P.forEach((pt, i) => {
        const nome = `Parte ${pt.k}`;
        const comp = `compassos ${pt.ini + 1}–${pt.fim}`;
        const MIN_MAO = 8; // uma mão com menos de 8 notas na parte só treina junto com a outra
        if (!pt.D && !pt.E) return;
        if (pt.D && pt.E) {
          if (pt.nD >= MIN_MAO) add(`p${pt.k}-D`, `${nome}, mão direita (${comp})`, 'D', i, i, 'mao');
          if (pt.nE >= MIN_MAO) add(`p${pt.k}-E`, `${nome}, mão esquerda (${comp})`, 'E', i, i, 'mao');
          add(`p${pt.k}-DE`, `${nome}, mãos juntas (${comp})`, 'DE', i, i, 'juntas');
        } else add(`p${pt.k}`, `${nome}, ${pt.D ? 'mão direita' : 'mão esquerda'} (${comp})`, pt.D ? 'D' : 'E', i, i, 'mao');
        if (i > 0) add(`p${P[i - 1].k}-${pt.k}`, `Ligar partes ${P[i - 1].k} e ${pt.k}`, 'DE', i - 1, i, 'ligar');
        if (P.length > 4 && i >= 3 && (i + 1) % 4 === 0) add(`b${P[i - 3].k}-${pt.k}`, `Bloco: partes ${P[i - 3].k} a ${pt.k}`, 'DE', i - 3, i, 'bloco');
      });
      if (P.length > 1) add('inteira', 'Música inteira', 'DE', 0, P.length - 1, 'inteira');
      add('final', 'Música inteira no tempo original', 'DE', 0, P.length - 1, 'final');
      plano.etapas.forEach((e, n) => { e.n = n + 1; e.id = `m:${musica.id}:${plano.sig}:${e.chave}`; });
    }
    cachePlanos.set(chaveCache, plano);
    return plano;
  }
  function aulaDaEtapa(musica, plano, e) {
    const cb = plano.cb, P = plano.partes;
    const ini = P[e.de].ini * cb, fim = P[e.ate].fim * cb;
    const fonte = e.tipo === 'D' ? plano.md : e.tipo === 'E' ? plano.me : plano.md.concat(plano.me);
    const notas = fonte.filter(n => n.t >= ini - 1e-6 && n.t < fim - 1e-6)
      .map(n => ({ ...n, t: +(n.t - ini).toFixed(4), d: +Math.min(n.d, fim - n.t).toFixed(4) }));
    const secoes = e.ate > e.de ? P.slice(e.de, e.ate + 1).map(pt => ({ t: +(pt.ini * cb - ini).toFixed(4), rotulo: `Parte ${pt.k}` })) : [];
    const bpm = Math.max(20, Math.round(musica.midi.bpm));
    const final = e.chave === 'final';
    return {
      id: e.id, titulo: e.titulo, tipo: 'pratica', bpm, compasso: Math.max(1, Math.round(cb)), maos: e.tipo, notas, secoes, metro: { num: musica.midi.num, den: musica.midi.den }, tom: musica.midi.tom,
      metricas: ['tempo', 'forca'], chaveTempo: 'tempoMusica',
      passa: final ? { acertos: 90, regularidade: 75, bpm: Math.round(bpm * 0.95) } : { acertos: 90, regularidade: 70 },
      criterio: final ? `Notas certas ≥ 90% e regularidade ≥ 75%, a ♩ = ${Math.round(bpm * 0.95)} ou mais.` : 'Notas certas ≥ 90% e regularidade ≥ 70%, no tempo que for confortável.',
      textoPassou: final ? 'Música concluída no tempo original. Parabéns!' : 'Etapa concluída. Pode seguir para a próxima.'
    };
  }
  function dicaEtapa(e, bpm) {
    return {
      mao: e.tipo === 'D' ? 'Só a mão direita. Comece devagar e só acelere quando a regularidade passar de 80%.'
        : 'Só a mão esquerda. Ela é o chão da música: tempo firme, sem pressa.',
      juntas: 'As duas mãos juntas nesta parte. Se travar, use Direita ou Esquerda no player para separar de novo por alguns minutos.',
      ligar: 'Toque as duas partes em sequência, sem parar na emenda. É na passagem de uma para a outra que a música costuma quebrar.',
      bloco: 'Quatro partes seguidas, para ganhar fôlego. Se errar no meio, continue: o objetivo é não parar.',
      inteira: 'A música inteira, no tempo que for confortável.',
      final: `A música inteira no tempo original (♩ = ${bpm}). Suba o tempo aos poucos: 70%, 80%, 90%, 100%.`
    }[e.grupo];
  }
  function progressoMusica(m) {
    const pl = planoMusica(m);
    const feitas = pl.etapas.filter(e => statusAula(e.id) === 'ok').length;
    const prox = pl.etapas.find(e => statusAula(e.id) !== 'ok') || pl.etapas[pl.etapas.length - 1];
    return { pl, feitas, total: pl.etapas.length, prox };
  }
  rotuloAula = id => {
    if (id === 'ouvir') return 'Ouvir a gravação';
    if (!id.startsWith('m:')) return 'aula ' + idTexto(id);
    const [, mid] = id.split(':');
    const m = estado.musicas.find(x => x.id === mid);
    if (!m) return 'música removida';
    const e = planoMusica(m).etapas.find(x => x.id === id);
    return `${m.titulo} · ${e ? e.titulo : 'etapa de uma divisão anterior'}`;
  };

  const musicaDaPeca = pecaId => estado.musicas.find(m => m.biblioteca === pecaId && !m.removida);
  // versões antigas dividiam uma trilha só no Dó central mesmo havendo outra trilha para a outra mão
  function corrigirConfig(m) {
    const c = m && m.config; if (!c || !c.md || !c.me || !c.md.includes('|')) return;
    if (c.md.split('|')[0] !== c.me.split('|')[0]) return;
    const novo = configPadrao(m.midi);
    if (novo.md !== c.md || novo.me !== c.me) { c.md = novo.md; c.me = novo.me; cachePlanos.clear(); salvarMusica(m); }
  }
  async function abrirPeca(peca) {
    let m = musicaDaPeca(peca.id); if (m) { corrigirConfig(m); return m; }
    const idFixo = 'b' + peca.id.replace(/[^a-z0-9]/gi, '');
    const antiga = estado.musicas.find(x => x.id === idFixo);
    if (antiga) { antiga.removida = false; antiga.biblioteca = peca.id; salvarMusica(antiga); corrigirConfig(antiga); return antiga; }
    const resp = await fetch('repertorio/' + peca.arquivo, { cache: 'force-cache' });
    if (!resp.ok) throw new Error('arquivo ' + resp.status);
    const midi = lerMidi(await resp.arrayBuffer(), peca.arquivo);
    if (peca.bpm) midi.bpm = peca.bpm;
    const config = Object.assign(configPadrao(midi), peca.config || {});
    m = { id: idFixo, titulo: peca.titulo, criada: new Date().toISOString(), atualizado_em: '', removida: false, biblioteca: peca.id, midi, config };
    salvarMusica(m);
    return m;
  }
  function bibliotecaHTML() {
    const lista = C.biblioteca || [];
    if (!lista.length) return '';
    const niveis = [...new Set(lista.map(p => p.nivel))].sort((a, b) => a - b);
    return `<div style="display:grid;gap:14px">
      <div class="aula-cab"><span class="rotulo">Biblioteca do curso</span><h2>Peças de domínio público, já prontas para estudar</h2>
        <p class="texto suave">Cada peça vem com o MIDI e o plano de estudo. Elas aparecem também nos módulos, na ordem em que Chopin as dava aos alunos.</p></div>
      ${niveis.map(n => `<div style="display:grid;gap:8px"><span class="rotulo">${esc((C.niveis || []).find(x => x.n === n)?.titulo ? `Nível ${n} · ${(C.niveis || []).find(x => x.n === n).titulo}` : `Nível ${n}`)}</span>
        <div class="biblioteca">${lista.filter(p => p.nivel === n).map(p => {
          const m = musicaDaPeca(p.id); const pr = m ? progressoMusica(m) : null;
          return `<article class="peca-card">
            <div><span class="rotulo">${esc(p.compositor)}</span><h3>${esc(p.titulo)}</h3><p class="aviso">${esc(p.descricao || '')}</p></div>
            ${pr ? `<div class="barra-prog" aria-hidden="true"><div style="width:${pr.total ? Math.round(100 * pr.feitas / pr.total) : 0}%"></div></div><p class="aviso">${pr.feitas} de ${pr.total} etapas</p>` : ''}
            <div class="linha-botoes"><button class="btn ${m ? '' : 'primario'}" type="button" data-peca="${esc(p.id)}">${m ? 'Continuar' : 'Estudar'}</button>${p.aula ? `<a class="btn" href="#aula-${esc(p.aula)}">Guia da aula ${idTexto(p.aula)}</a>` : ''}</div>
          </article>`;
        }).join('')}</div></div>`).join('')}
    </div>`;
  }
  function ligarBiblioteca(el, msg) {
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-peca]'); if (!b) return;
      const peca = (C.biblioteca || []).find(p => p.id === b.dataset.peca); if (!peca) return;
      b.disabled = true; if (msg) msg.textContent = 'Carregando a peça…';
      try { const m = await abrirPeca(peca); location.hash = 'musica-' + m.id; }
      catch (err) { if (msg) msg.textContent = 'Não consegui carregar a peça (' + err.message + ').'; b.disabled = false; }
    });
  }

  function salvarMusica(m) {
    m.atualizado_em = new Date().toISOString(); m.sync = false;
    const jaTem = estado.musicas.find(x => x.id === m.id);
    if (!jaTem) estado.musicas.push(m); else if (jaTem !== m) Object.assign(jaTem, m);
    salvar(); Nuvem.agendar();
  }

  function formMusica(alvo, m, aoSalvar, aoCancelar) {
    const ops = opcoesFontes(m.midi);
    const sel = (id, atual) => `<select id="${id}" class="entrada">${ops.map(o => `<option value="${esc(o.v)}" ${o.v === atual ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`;
    const c = m.config;
    alvo.innerHTML = `<form class="form-musica" id="form-musica">
      <div class="grade">
        <label class="campo" for="m-titulo">Nome da música <input id="m-titulo" class="entrada" value="${esc(m.titulo)}" required maxlength="80"></label>
        <div class="campo"><span>Original</span><b class="mono" style="color:var(--ink)">♩ = ${Math.round(m.midi.bpm)} · ${m.midi.num}/${m.midi.den}</b></div>
      </div>
      <div class="grade">
        <label class="campo" for="m-md">Mão direita toca ${sel('m-md', c.md)}</label>
        <label class="campo" for="m-me">Mão esquerda toca ${sel('m-me', c.me)}</label>
      </div>
      <div class="grade">
        <div class="campo"><span>Nível</span><div class="seg" role="group" aria-label="Nível">
          <button type="button" data-nivel="simples" aria-pressed="${c.nivel === 'simples'}">Simplificado</button>
          <button type="button" data-nivel="completo" aria-pressed="${c.nivel === 'completo'}">Completo</button></div>
          <span class="aviso">Simplificado: uma nota por vez em cada mão (a de cima na direita, a de baixo na esquerda).</span></div>
        <div class="campo"><span>Tamanho de cada parte</span><div class="seg" role="group" aria-label="Tamanho da parte">
          ${[2, 4, 8].map(n => `<button type="button" data-tamanho="${n}" aria-pressed="${c.tamanho === n}">${n} compassos</button>`).join('')}</div></div>
      </div>
      <p class="aviso" id="m-resumo"></p>
      <div class="linha-botoes"><button class="btn primario" type="submit">${aoCancelar ? 'Salvar ajustes' : 'Criar plano de estudo'}</button>
        <button class="btn" type="button" id="m-cancelar">Cancelar</button></div>
    </form>`;
    const rascunho = () => ({ ...m, id: m.id || 'rascunho', atualizado_em: 'r' + Math.random(), config: { md: $('#m-md').value, me: $('#m-me').value, nivel: $('[data-nivel][aria-pressed="true"]').dataset.nivel, tamanho: +$('[data-tamanho][aria-pressed="true"]').dataset.tamanho } });
    const resumo = () => {
      const r = rascunho(); const pl = planoMusica(r); cachePlanos.clear();
      $('#m-resumo').textContent = !r.config.md && !r.config.me ? 'Escolha o que cada mão vai tocar.'
        : `${pl.compassos} compassos com notas · ${pl.partes.length} parte${pl.partes.length === 1 ? '' : 's'} · ${pl.etapas.length} etapas de estudo`;
    };
    alvo.addEventListener('click', e => {
      const b = e.target.closest('button[data-nivel],button[data-tamanho]'); if (!b) return;
      const attr = b.dataset.nivel ? 'data-nivel' : 'data-tamanho';
      $$(`[${attr}]`, alvo).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      resumo();
    });
    $('#m-md').addEventListener('change', resumo); $('#m-me').addEventListener('change', resumo);
    $('#m-cancelar').addEventListener('click', () => { alvo.innerHTML = ''; if (aoCancelar) aoCancelar(); });
    $('#form-musica').addEventListener('submit', ev => {
      ev.preventDefault();
      const r = rascunho();
      if (!r.config.md && !r.config.me) { $('#m-resumo').textContent = 'Escolha o que cada mão vai tocar.'; return; }
      m.titulo = $('#m-titulo').value.trim() || m.titulo; m.config = r.config;
      cachePlanos.clear();
      aoSalvar(m);
    });
    resumo();
  }

  function renderMusicas() {
    const el = $('#vista-musicas');
    const lista = musicasVisiveis();
    el.innerHTML = `<div style="display:grid;gap:28px">
      <div class="aula-cab"><span class="rotulo">Repertório</span><h1>Músicas</h1>
        <p class="texto suave">Escolha uma peça da biblioteca ou importe o arquivo MIDI de uma música. O site divide em partes e monta o caminho: cada parte com uma mão de cada vez, depois juntas, depois ligada à anterior, até a música inteira no tempo original.</p></div>
      <div class="importar">
        <div class="linha-botoes">
          <label class="btn primario" for="arquivo-midi">Importar arquivo MIDI</label>
          <input type="file" id="arquivo-midi" class="oculto">
          <span class="aviso">O arquivo fica neste aparelho e na sua conta. Não vai para o site público.</span>
        </div>
        <p class="aviso" id="import-msg" aria-live="polite"></p>
        <div id="config-musica"></div>
      </div>
      ${filaVideoHTML()}
      ${bibliotecaHTML()}
      ${lista.length ? `<div class="aula-cab"><span class="rotulo">Em estudo</span><h2>Suas músicas</h2></div><div class="musicas">${lista.map(m => {
        const { feitas, total, prox, pl } = progressoMusica(m);
        const min = Math.round(estado.sessoes.filter(s => s.aula.startsWith('m:' + m.id + ':')).reduce((a, s) => a + (s.minutos || 0), 0));
        return `<article class="musica-card">
          <h3>${esc(m.titulo)}</h3>
          <p class="mono suave" style="font-size:.85rem">♩ = ${Math.round(m.midi.bpm)} · ${pl.compassos} compassos · ${pl.partes.length} partes${min ? ` · ${min} min praticados` : ''}</p>
          <div class="barra-prog" aria-hidden="true"><div style="width:${total ? Math.round(100 * feitas / total) : 0}%"></div></div>
          <p class="aviso">${feitas} de ${total} etapas</p>
          <div class="linha-botoes">
            <a class="btn primario" href="#musica-${esc(m.id)}">${feitas ? 'Continuar' : 'Começar'}${prox ? ': ' + esc(prox.titulo) : ''}</a>
            <button class="btn" type="button" data-remover="${esc(m.id)}">Remover</button>
          </div>
        </article>`;
      }).join('')}</div>` : `<p class="suave">Nenhuma música ainda. Importe um arquivo .mid para começar.${Nuvem.logado ? '' : ' Se você já importou em outro aparelho, entre na sua conta na aba Progresso para trazer as músicas.'}</p>`}
    </div>`;
    const msg = $('#import-msg');
    ligarBiblioteca(el, msg); ligarFilaVideo(el);
    $('#arquivo-midi').addEventListener('change', async ev => {
      const arq = ev.target.files && ev.target.files[0]; if (!arq) return;
      msg.textContent = 'Lendo o arquivo…';
      try {
        const midi = lerMidi(await arq.arrayBuffer(), arq.name);
        const m = { id: novoId(), titulo: midi.titulo, criada: new Date().toISOString(), atualizado_em: '', removida: false, midi, config: configPadrao(midi) };
        msg.textContent = `${midi.fontes.length} instrumento${midi.fontes.length === 1 ? '' : 's'} encontrado${midi.fontes.length === 1 ? '' : 's'}. Já sugeri o que cada mão toca; ajuste se quiser.`;
        formMusica($('#config-musica'), m, salva => { salvarMusica(salva); location.hash = 'musica-' + salva.id; });
      } catch (e) {
        msg.textContent = { 'nao-midi': 'Esse arquivo não é um MIDI (.mid). Escolha outro.', smpte: 'Esse MIDI usa um formato de tempo de vídeo (SMPTE) que o curso não lê. Tente outra versão do arquivo.', 'sem-notas': 'Não encontrei notas de piano nesse arquivo (só bateria ou nada).' }[e.message] || 'Não consegui ler esse arquivo: ' + e.message;
      }
      ev.target.value = '';
    });
    const grade = $('.musicas', el);
    if (grade) grade.addEventListener('click', e => {
      const b = e.target.closest('[data-remover]'); if (!b) return;
      if (b.dataset.confirmar !== 'sim') { b.dataset.confirmar = 'sim'; b.textContent = 'Confirmar remoção'; b.classList.add('perigo'); setTimeout(() => { if (b.isConnected) { b.dataset.confirmar = ''; b.textContent = 'Remover'; b.classList.remove('perigo'); } }, 4000); return; }
      const m = acharMusica(b.dataset.remover); if (!m) return;
      m.removida = true; salvarMusica(m); renderMusicas();
    });
  }

  // tutorial do YouTube: o site guarda o pedido na conta; o Mac lê as teclas do vídeo e devolve o MIDI
  const ROTULO_PEDIDO = { fila: 'Na fila: esperando o Mac ler o vídeo', processando: 'O Mac está lendo o vídeo…', pronto: 'Pronto: importando…' };
  function filaVideoHTML() {
    const pedidos = pedidosVisiveis();
    const logado = Nuvem.logado;
    return `<div class="importar fila-video">
      <div><span class="rotulo">Do YouTube</span><h2 style="margin:4px 0 0">Tutorial em vídeo</h2></div>
      <p class="texto suave">Cole o link de um tutorial com o teclado na tela (teclas acesas, estilo Synthesia). O Mac baixa o vídeo, lê as teclas, separa as mãos pela cor e a música aparece aqui, na sua conta, com partitura e plano de estudo.</p>
      <form id="form-video" class="linha-botoes">
        <input class="entrada" id="video-url" type="url" inputmode="url" placeholder="https://www.youtube.com/watch?v=…" required style="flex:1;min-width:240px" ${logado ? '' : 'disabled'}>
        <button class="btn primario" type="submit" ${logado ? '' : 'disabled'}>Enviar para a fila</button>
      </form>
      <p class="aviso" id="video-msg" aria-live="polite">${logado ? 'O vídeo é lido no seu Mac, que precisa estar ligado. Leva uns 20 segundos depois que ele vê o pedido.' : 'Entre na sua conta na aba Progresso: a fila fica na nuvem, e é nela que o Mac procura os pedidos.'}</p>
      ${pedidos.length ? `<div class="pedidos">${pedidos.map(m => { const p = m.pedido; return `<div class="pedido" data-pedido="${esc(m.id)}" data-estado="${esc(p.estado)}">
        <div class="pedido-info"><b>${esc(m.titulo)}</b><a class="suave" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url.replace(/^https?:\/\/(www\.)?/, ''))}</a>
          <span class="estado">${p.estado === 'erro' ? 'Não deu: ' + esc(p.erro || 'erro ao ler o vídeo') : esc(ROTULO_PEDIDO[p.estado] || p.estado)}</span></div>
        <div class="linha-botoes">${p.estado === 'erro' ? `<button class="btn" type="button" data-refazer="${esc(m.id)}">Tentar de novo</button>` : ''}<button class="btn" type="button" data-remover-pedido="${esc(m.id)}">Remover</button></div>
      </div>`; }).join('')}</div>` : ''}
    </div>`;
  }
  let filaTimer = null;
  function ligarFilaVideo(el) {
    const form = $('#form-video', el), msg = $('#video-msg', el);
    if (!form) return;
    form.addEventListener('submit', e => {
      e.preventDefault();
      const url = $('#video-url', el).value.trim();
      if (!URL_VIDEO.test(url)) { msg.textContent = 'Isso não parece um link do YouTube. Cole o endereço do vídeo (youtube.com/watch?v=… ou youtu.be/…).'; return; }
      const m = { id: novoId(), titulo: 'Vídeo do YouTube', criada: new Date().toISOString(), atualizado_em: '', removida: false, pedido: { url, estado: 'fila', criado: new Date().toISOString() } };
      salvarMusica(m); renderMusicas();
    });
    el.addEventListener('click', e => {
      const r = e.target.closest('[data-refazer]'), x = e.target.closest('[data-remover-pedido]');
      const m = r ? estado.musicas.find(k => k.id === r.dataset.refazer) : x ? estado.musicas.find(k => k.id === x.dataset.removerPedido) : null;
      if (!m) return;
      if (r) { m.pedido.estado = 'fila'; delete m.pedido.erro; } else m.removida = true;
      salvarMusica(m); renderMusicas();
    });
    // enquanto há pedido esperando, confere a nuvem de tempos em tempos
    clearTimeout(filaTimer);
    if (Nuvem.logado && pedidosVisiveis().some(m => ['fila', 'processando', 'pronto'].includes(m.pedido.estado)))
      filaTimer = setTimeout(() => { if (location.hash === '#musicas' && !document.hidden) Nuvem.sincronizar(); }, 15000);
  }

  const etapaEscolhida = new Map();
  function renderMusica(id) {
    const el = $('#vista-musicas');
    const m = acharMusica(id); if (m && m.biblioteca) corrigirConfig(m);
    if (!m) { el.innerHTML = `<div style="display:grid;gap:16px"><h1>Música não encontrada</h1><p class="suave">Ela pode ter sido removida, ou ainda não chegou da nuvem neste aparelho.</p><a class="btn" href="#musicas">Ver suas músicas</a></div>`; return; }
    const { pl, feitas, total, prox } = progressoMusica(m);
    if (!pl.etapas.length) { el.innerHTML = `<div style="display:grid;gap:16px"><h1>${esc(m.titulo)}</h1><p class="suave">Nenhuma nota nas mãos escolhidas.</p><button class="btn" id="ajustar">Ajustar mãos e partes</button><div id="config-musica"></div></div>`; $('#ajustar').onclick = () => formMusica($('#config-musica'), m, s => { salvarMusica(s); renderMusica(id); }, () => {}); return; }
    const n = etapaEscolhida.get(id) || prox.n;
    const e = pl.etapas.find(x => x.n === n) || prox;
    const a = aulaDaEtapa(m, pl, e);
    const status = x => statusAula(x.id);
    el.innerHTML = `<div style="display:grid;gap:22px">
      <div class="aula-cab"><span class="rotulo">Música</span><h1>${esc(m.titulo)}</h1>
        <div class="meta"><span>♩ = ${Math.round(m.midi.bpm)}</span><span>${m.midi.num}/${m.midi.den}</span><span>${pl.compassos} compassos</span><span>${pl.partes.length} partes de ${m.config.tamanho}</span><span>${m.config.nivel === 'simples' ? 'simplificado' : 'completo'}</span></div>
        <div class="linha-botoes"><button class="btn" type="button" id="ajustar">Ajustar mãos e partes</button><a class="btn" href="#musicas">Todas as músicas</a></div>
      </div>
      <div id="config-musica"></div>
      <div class="plano-estudo">
        <div class="plano-cab"><span class="rotulo">Plano de estudo</span><span class="mono suave">${feitas} de ${total} etapas</span></div>
        <div class="barra-prog" aria-hidden="true"><div style="width:${Math.round(100 * feitas / total)}%"></div></div>
        <ol class="etapas" id="etapas">${pl.etapas.map(x => `<li><button type="button" class="etapa" data-etapa="${x.n}" ${x.n === e.n ? 'aria-current="step"' : ''}>
          <span class="n">${x.n}</span><span class="t">${esc(x.titulo)}</span>${status(x) === 'ok' ? '<span class="chip ok">passou</span>' : status(x) === 'andamento' ? '<span class="chip andamento">praticando</span>' : x.n === prox.n ? '<span class="chip">próxima</span>' : ''}</button></li>`).join('')}</ol>
      </div>
      <div class="aula-cab"><span class="rotulo">Etapa ${e.n} de ${total}</span><h2>${esc(e.titulo)}</h2><p class="texto suave">${esc(dicaEtapa(e, a.bpm))} O tempo começa em ${Math.round((estado.prefs.tempoMusica ?? 0.6) * 100)}% do original; ajuste no controle Tempo.</p>
        <p class="aviso">Os números nas notas são uma sugestão de dedilhado calculada pelo site, seguindo Chopin: dedos longos nas teclas pretas, polegar nas brancas. Se algum dedo não encaixar na sua mão, use o que for mais natural e mantenha sempre o mesmo.</p></div>
      ${htmlPlayer(a)}
      <div id="resultado"></div>
      <div class="criterio"><span class="rotulo">Para passar</span><p>${esc(a.criterio)}</p><div class="concluir-manual"><button class="btn" type="button" data-concluir="${a.id}">✓ Marcar como concluída e seguir</button><small>Para quando você já treinou bastante e quer seguir sem a aprovação do site. A aula fica marcada como concluída por você, e dá para refazer depois.</small></div></div>
      ${historicoAula(a.id)}
    </div>`;
    const atual = $('#etapas [aria-current="step"]');
    if (atual) atual.parentElement.parentElement.scrollTop = Math.max(0, atual.offsetTop - 80);
    $('#etapas').addEventListener('click', ev => {
      const b = ev.target.closest('[data-etapa]'); if (!b) return;
      etapaEscolhida.set(id, +b.dataset.etapa);
      if (playerAtual) { playerAtual.destruir(); playerAtual = null; }
      renderMusica(id);
      const pl2 = $('#player'); if (pl2) pl2.scrollIntoView({ block: 'center' });
    });
    $('#ajustar').addEventListener('click', () => formMusica($('#config-musica'), m, s => { salvarMusica(s); etapaEscolhida.delete(id); if (playerAtual) { playerAtual.destruir(); playerAtual = null; } renderMusica(id); }, () => {}));
    montarPlayer(a, {
      aoResultado: ({ r }) => {
        const seguinte = pl.etapas.find(x => x.n === e.n + 1);
        if (r.passou && !r.parcial && seguinte) {
          const caixa = $('#resultado .resultado');
          const b = document.createElement('button');
          b.className = 'btn primario'; b.type = 'button'; b.textContent = `Próxima etapa: ${seguinte.titulo}`;
          b.addEventListener('click', () => { etapaEscolhida.set(id, seguinte.n); if (playerAtual) { playerAtual.destruir(); playerAtual = null; } renderMusica(id); $('#player').scrollIntoView({ block: 'center' }); });
          caixa.appendChild(b);
        }
      }
    });
  }


  /* ------------------------------------------------------------ jornada do dia (Hoje) */
  const MIN_DIA_PADRAO = 45;
  const Jornada = {
    ativa: false,
    get limite() { return clamp(+estado.prefs.minutosDia || MIN_DIA_PADRAO, 20, 120); },
    get hoje() { const j = estado.jornada; return j && j.dia === hojeStr() ? j : null; },
    garantir() { if (!this.hoje) { estado.jornada = { dia: hojeStr(), passo: 0, feitos: {} }; salvar(); } return estado.jornada; },
    minutosHoje() { return estado.sessoes.filter(s => s.dia === hojeStr() && ((!s.aula.startsWith('ouvido:') && !s.aula.startsWith('m:')) || s.jornada)).reduce((a, s) => a + (s.minutos || 0), 0); },
    bloqueado() { return this.minutosHoje() >= Jornada.limite; },
    ehTecnica(a) { return a.tipo === 'pratica' && [1, 2, 8, 9, 12].includes(a.modulo) && a.id !== '1-1'; },
    ultimaSessao(id) { let t = ''; estado.sessoes.forEach(s => { if (s.aula === id && s.quando > t) t = s.quando; }); return t; },
    plano() {
      const feita = id => statusAula(id) === 'ok';
      const ordem = ORDEM.filter(id => id !== '1-1');
      // 3) exercício ou peça: a próxima aula do curso ainda não concluída
      let exercicio = ordem.find(id => !feita(id)) || ordem[ordem.length - 1];
      const provaAgora = PROVAS.map(p => p.nivel).find(n => provaPendente(n));
      // 2) técnica: enquanto o nível 1 não acabou, a próxima aula dele; depois, rodízio das escalas já liberadas
      const nivel1 = ordem.filter(id => AULAS.get(id).modulo <= 2);
      let tecnica = nivel1.find(id => !feita(id));
      if (tecnica && tecnica === exercicio) {
        exercicio = ordem.find(id => !feita(id) && id !== tecnica) || exercicio;
      }
      if (!tecnica) {
        const modAtual = AULAS.get(exercicio).modulo;
        const pool = ORDEM.filter(id => this.ehTecnica(AULAS.get(id)) && AULAS.get(id).modulo <= Math.max(2, modAtual) && id !== exercicio);
        pool.sort((x, y) => this.ultimaSessao(x).localeCompare(this.ultimaSessao(y)) || ORDEM.indexOf(x) - ORDEM.indexOf(y));
        tecnica = pool[0] || '2-1';
      }
      const modEx = C.modulos.find(m => m.n === AULAS.get(exercicio).modulo);
      // 5) revisão: a aula em andamento mais recente que ainda não passou (se houver)
      const emAndamento = ORDEM.filter(id => statusAula(id) === 'andamento' && ![tecnica, exercicio, '1-1'].includes(id));
      emAndamento.sort((x, y) => this.ultimaSessao(y).localeCompare(this.ultimaSessao(x)));
      // ---- o que entra no dia depende do nível, na ordem de ensino de Chopin (curriculo.RECEITAS)
      const modAtualN = AULAS.get(exercicio).modulo;
      const nivelN = provaAgora || nivelDaAula(exercicio) || 1;
      this.nivelPlano = nivelN;
      const T = this.limite;
      // rodízio: aulas já feitas ou de módulos anteriores, a menos recente primeiro
      const rod = ids => ids.filter(id => AULAS.has(id) && !aulaTrancada(id) && id !== exercicio && id !== tecnica && (feita(id) || AULAS.get(id).modulo < modAtualN))
        .sort((x, y) => this.ultimaSessao(x).localeCompare(this.ultimaSessao(y)) || ORDEM.indexOf(x) - ORDEM.indexOf(y));
      const pool = pred => rod(ORDEM.filter(id => pred(AULAS.get(id))));
      // técnica por nível (quando o nível 1 já acabou): escalas; tonalidades; cromática/terças/oitavas; um Estudo
      if (!tecnica || nivelN >= 2) {
        const mods = nivelN <= 2 ? [1, 2] : nivelN === 3 ? [1, 2, 8, 9] : nivelN === 4 ? [8, 9, 12, 14] : [12, 16];
        const cand = pool(a => mods.includes(a.modulo) && (a.tipo === 'pratica' || a.modulo === 16) && a.id !== '1-1' && !/^Leitura/.test(a.titulo));
        if (nivelN >= 3) { // nas tonalidades, prefere o módulo mais recente (as escalas do nível 1 só quando já rodou tudo)
          cand.sort((x, y) => this.ultimaSessao(x).localeCompare(this.ultimaSessao(y)) || AULAS.get(y).modulo - AULAS.get(x).modulo);
        }
        if (!tecnica || cand.length) tecnica = cand[0] || tecnica || '2-1';
      }
      const bach = pool(a => [5, 7].includes(a.modulo));
      if (nivelN >= 3) bach.sort((x, y) => this.ultimaSessao(x).localeCompare(this.ultimaSessao(y)) || AULAS.get(y).modulo - AULAS.get(x).modulo || ORDEM.indexOf(x) - ORDEM.indexOf(y)); // do nível 3 em diante, as peças de Bach e Field na frente dos trechos do Minueto
      const maestro = pool(a => ['4-1', '4-2', '4-4'].includes(a.id));
      const pedal = pool(a => a.id === '4-3' || a.modulo === 13);
      const leitura = pool(a => /^Leitura/.test(a.titulo));
      const rubs = (C.aulasRubato || []).map(a => a.id).filter(id => !aulaTrancada(id)).sort((x, y) => this.ultimaSessao(x).localeCompare(this.ultimaSessao(y)));
      const extra2 = ordem.find(id => !feita(id) && id !== exercicio && id !== tecnica && !aulaTrancada(id)) || null;
      const aulaB = (id, titulo, peso, min, max) => id ? { tipo: 'aula', aula: id, titulo, sub: AULAS.get(id).titulo, peso, min, max } : null;
      const ouvB = (bloco, titulo, sub, fixo) => OUV ? { tipo: 'ouvido', bloco, titulo, sub, fixo } : null;
      // o bloco Cantar (microfone) fica fora da jornada: o app MIDIWeb do iPad não libera o microfone; está na aba Ouvido, para quem abrir no Safari
      const tirar = () => ouvB('tirar', 'Tirar de ouvido', 'Uma frase da peça, sem partitura', 6);
      const ditado = () => ouvB('ditado', 'Ditado', 'Ouvir e tocar de volta', 5);
      const intervalos = () => ouvB('intervalos', 'Intervalos', 'Achar a segunda nota', 4);
      const ouvir = { tipo: 'ouvir', modulo: modEx, titulo: 'Ouvir a gravação', sub: modEx && modEx.ouvir ? modEx.ouvir.rotulo : 'A gravação do módulo', fixo: 5 };
      const revisao = () => emAndamento[0] && T >= 30 ? aulaB(emAndamento[0], 'Revisão', 2, 5, 15) : null;
      const segunda = () => extra2 && T >= 90 ? aulaB(extra2, 'Segunda aula', 2, 10, 20) : null;
      const rubato = (peso, tMin) => rubs.length && T >= tMin ? aulaB(rubs[0], 'Rubato', peso, 5, 12) : null;
      const cabeca = [
        { tipo: 'corpo', aula: '1-1', titulo: 'Corpo', sub: 'Soltar ombros, braço e pulso', fixo: T < 30 ? 3 : 5 },
        { tipo: 'aula', aula: tecnica, titulo: 'Técnica', sub: AULAS.get(tecnica).titulo, peso: 3, min: T < 30 ? 4 : 5, max: 25 },
        provaAgora ? { tipo: 'prova', nivel: provaAgora, titulo: 'Prova de nível', sub: provaDe(provaAgora).titulo, fixo: 15 }
          : { tipo: 'aula', aula: exercicio, titulo: 'Exercício ou peça', sub: AULAS.get(exercicio).titulo, peso: 4, min: T < 30 ? 6 : 10, max: nivelN >= 5 ? 40 : 30 },
      ];
      const porNivel = {
        1: [ouvir, T >= 60 ? intervalos() : null, T >= 90 ? ditado() : null, revisao(), segunda()],
        2: [T >= 45 ? aulaB(maestro[0], 'Esquerda maestro', 1.5, 4, 10) : null, T >= 45 ? aulaB(bach[0], 'Bach de cada dia', 1.5, 5, 12) : null,
            T >= 60 && leitura[0] ? { tipo: 'aula', aula: leitura[0], titulo: 'Leitura', sub: AULAS.get(leitura[0]).titulo, fixo: 4 } : null,
            ouvir, T >= 60 ? tirar() : null, T >= 90 ? ditado() : null, T >= 90 ? intervalos() : null, revisao(), segunda()],
        3: [T >= 45 ? aulaB(bach[0], 'Bach e Field', 1.5, 5, 12) : null,
            modAtualN >= 10 ? rubato(1.5, 45) : (T >= 60 ? aulaB(maestro[0], 'Esquerda maestro', 1, 4, 8) : null),
            T >= 60 && leitura[0] ? { tipo: 'aula', aula: leitura[0], titulo: 'Leitura', sub: AULAS.get(leitura[0]).titulo, fixo: 4 } : null,
            ouvir, T >= 45 ? tirar() : null, T >= 75 ? ditado() : null, T >= 90 ? intervalos() : null, revisao(), segunda()],
        4: [rubato(1.5, 40), T >= 60 ? aulaB(pedal[0], 'Pedal como cor', 1, 4, 10) : null, T >= 60 ? aulaB(bach[0], 'Bach e Field', 1, 5, 10) : null,
            T >= 75 && leitura[0] ? { tipo: 'aula', aula: leitura[0], titulo: 'Leitura', sub: AULAS.get(leitura[0]).titulo, fixo: 4 } : null,
            ouvir, T >= 45 ? tirar() : null, T >= 75 ? ditado() : null, T >= 90 ? intervalos() : null, revisao(), segunda()],
        5: [rubato(1, 45), T >= 60 ? aulaB(bach[0], 'Bach', 1, 5, 10) : null, T >= 75 ? aulaB(pedal[0], 'Pedal', 1, 4, 10) : null,
            ouvir, T >= 60 ? tirar() : null, T >= 90 ? ditado() : null, T >= 105 ? intervalos() : null, revisao(), segunda()],
      };
      const blocos = [...cabeca, ...(porNivel[nivelN] || porNivel[1])].filter(Boolean);
      const fixos = blocos.reduce((s, b) => s + (b.fixo || 0), 0);
      let resto = Math.max(0, T - fixos);
      const flex = blocos.filter(b => b.peso);
      const somaPeso = flex.reduce((s, b) => s + b.peso, 0) || 1;
      flex.forEach(b => { b.min = Math.max(b.min, 1); b.mn = clamp(Math.round(resto * b.peso / somaPeso), b.min, b.max); });
      // sobras e faltas: ajusta no exercício principal, depois na técnica
      let dif = resto - flex.reduce((s, b) => s + b.mn, 0);
      for (const b of [flex.find(b => b.titulo === 'Exercício ou peça'), flex.find(b => b.titulo === 'Técnica'), ...flex]) {
        if (!b || !dif) continue;
        const novo = clamp(b.mn + dif, b.min, b.max); dif -= novo - b.mn; b.mn = novo;
      }
      const passos = blocos.map(b => ({ tipo: b.tipo, aula: b.aula, nivel: b.nivel, modulo: b.modulo, bloco: b.bloco, titulo: b.titulo, sub: b.sub, min: b.fixo || b.mn }));
      const j = this.hoje;
      (j && j.extras || []).forEach(x => { const id = typeof x === 'string' ? x : x.id; const min = typeof x === 'string' ? 10 : x.min; if (AULAS.has(id)) passos.push({ tipo: 'aula', aula: id, min, titulo: 'Continuação do curso', sub: AULAS.get(id).titulo }); });
      return passos;
    },
    proximaExtra(plano) {
      const usadas = new Set(plano.map(p => p.aula).filter(Boolean));
      const id = ORDEM.find(x => x !== '1-1' && !usadas.has(x) && statusAula(x) !== 'ok') || null;
      return id && !aulaTrancada(id) ? id : null;
    },
    adicionarExtra(id) {
      const j = this.garantir(); j.extras = j.extras || [];
      // a próxima aula entra com o tempo que ainda cabe no dia (entre 5 e 25 min)
      const restam = Math.round(this.limite - this.minutosHoje());
      j.extras.push({ id, min: clamp(restam, 5, 25) });
      j.passo = this.plano().length - 1; salvar();
    },
    marcar(passo) { const j = this.garantir(); j.feitos[passo] = true; salvar(); },
    feito(passo) { const j = this.hoje; return !!(j && j.feitos[passo]); },
    inicioPasso(passo) { const j = this.garantir(); j.inicios = j.inicios || {}; if (!j.inicios[passo]) { j.inicios[passo] = Date.now(); salvar(); } return j.inicios[passo]; },
    niveisConcluidos() {
      return (C.niveis || []).filter(nv => nivelCompleto(nv.n) && (!provaDe(nv.n) || provaPassada(nv.n))).map(nv => nv.n);
    }
  };
  let cronometro = null;
  function ligarCronometro(passo, minutos, aoCumprir) {
    if (cronometro) clearInterval(cronometro);
    const el = $('#hoje-cron'); if (!el) return;
    const ini = Jornada.inicioPasso(passo);
    let cumpriu = false;
    const tick = () => {
      const s = Math.floor((Date.now() - ini) / 1000), alvo = minutos * 60;
      const mm = String(Math.floor(s / 60)).padStart(2, '0'), ss = String(s % 60).padStart(2, '0');
      el.textContent = `${mm}:${ss} de ${minutos}:00`;
      el.dataset.estado = s >= alvo ? 'ok' : s >= alvo * 0.6 ? 'quase' : '';
      if (s >= alvo && !cumpriu) { cumpriu = true; if (aoCumprir) aoCumprir(); }
    };
    tick(); cronometro = setInterval(tick, 1000);
  }

  document.addEventListener('change', e => {
    if (e.target && e.target.id === 'minutos-dia') { estado.prefs.minutosDia = +e.target.value; salvar(); const j = Jornada.hoje; if (j) { j.passo = Math.min(j.passo, Jornada.plano().length - 1); } renderHoje(); }
  });
  function renderHoje() {
    const el = $('#vista-hoje');
    Jornada.ativa = true;
    if (playerAtual) { playerAtual.destruir(); playerAtual = null; }
    const j = Jornada.garantir();
    const plano = Jornada.plano();
    const min = Jornada.minutosHoje();
    const d = new Date();
    const dataTxt = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const barra = `<div class="hoje-cab">
        <span class="rotulo">Hoje · ${esc(dataTxt)}</span>
        <div class="hoje-tempo"><div class="barra-prog" aria-hidden="true"><div style="width:${Math.min(100, Math.round(100 * min / Jornada.limite))}%"></div></div><span class="mono">${Math.round(min)} de ${Jornada.limite} min</span>
          <label class="tempo-dia" title="Quanto tempo você quer treinar hoje; a jornada se divide por prioridade">Tempo do dia <select id="minutos-dia">${[20, 30, 45, 60, 75, 90, 105, 120].map(v => `<option value="${v}" ${v === Jornada.limite ? 'selected' : ''}>${v} min</option>`).join('')}</select></label></div>
        <ol class="passos-dia">${plano.map((p, i) => `<li class="${i === j.passo ? 'atual' : ''} ${Jornada.feito(i) ? 'feito' : ''}"><span class="n">${i + 1}</span><span><b>${esc(p.titulo)}</b><small>${p.min} min</small></span></li>`).join('')}</ol>
        ${(() => { const rc = (C.receitas || []).find(r => r.n === Jornada.nivelPlano); return rc ? `<details class="receita"><summary><span class="rotulo">Como Chopin ensinava no nível ${rc.n}</span> <b>${esc(rc.titulo)}</b></summary><p class="texto">${esc(rc.texto)}</p>${blocoNarracao('receita-' + rc.n, 'A prática deste nível', rc.narracao)}</details>` : ''; })()}
      </div>`;
    if (Jornada.bloqueado()) {
      el.innerHTML = `<div style="display:grid;gap:22px">${barra}
        <div class="hoje-fim">
          <h1>Treino de hoje completo.</h1>
          <p class="texto">Você fez ${Math.round(min)} minutos. Chopin não deixava os alunos passarem do ponto: o curso fecha até amanhã (o tempo do dia pode ser mudado na aba Hoje, antes de começar). Se quiser continuar ao piano, toque as músicas da sua lista, como treino à parte.</p>
          <div class="linha-botoes"><a class="btn primario" href="#ouvido">Treino de ouvido (à parte, 15 min)</a><a class="btn" href="#musicas">Tocar músicas</a><a class="btn" href="#progresso">Ver progresso</a></div>
        </div></div>`;
      return;
    }
    if (j.passo >= plano.length) {
      const prox = Jornada.proximaExtra(plano);
      const restam = Math.max(0, Math.round(Jornada.limite - min));
      const seguirJa = prox && restam >= 5;
      el.innerHTML = `<div style="display:grid;gap:22px">${barra}
        <div class="hoje-fim">
          <h1>${(j.extras || []).length ? 'Aula concluída.' : 'Jornada de hoje concluída.'}</h1>
          <p class="texto">${Math.round(min)} minutos feitos. Ainda cabem ${restam} minutos no tempo de hoje${seguirJa ? ': o curso continua com a próxima aula' : prox ? '' : '. Não há aula seguinte liberada'}.</p>
          <div class="linha-botoes">
            ${prox ? `<button class="btn primario" type="button" id="hoje-proxima">Continuar o curso: ${idTexto(prox)} ${esc(AULAS.get(prox).titulo)} → ${Fluxo.ligado() && seguirJa ? '<span class="mono" id="hoje-proxima-seg">4</span>' : ''}</button>` : ''}
            ${plano.map((p, i) => `<button class="btn" type="button" data-repetir="${i}">Repetir ${esc(p.titulo.toLowerCase())}</button>`).join('')}
            <a class="btn" href="#ouvido">Treino de ouvido (à parte)</a>
            <a class="btn" href="#musicas">Tocar músicas</a>
          </div>
        </div></div>`;
      el.querySelectorAll('[data-repetir]').forEach(b => b.addEventListener('click', () => { if (cronometro) clearInterval(cronometro); j.passo = +b.dataset.repetir; j.feitos[j.passo] = false; salvar(); renderHoje(); }));
      const bp = $('#hoje-proxima');
      if (bp) {
        const seguir = () => { if (cronometro) clearInterval(cronometro); Jornada.adicionarExtra(prox); renderHoje(); window.scrollTo(0, 0); };
        bp.addEventListener('click', seguir);
        if (Fluxo.ligado() && seguirJa) { let n = 4; if (cronometro) clearInterval(cronometro); cronometro = setInterval(() => { n--; const sp = $('#hoje-proxima-seg'); if (sp) sp.textContent = n; if (n <= 0) seguir(); }, 1000); }
      }
      return;
    }
    const novoNivel = Jornada.niveisConcluidos().find(n => !estado.niveisVistos.includes(n));
    if (novoNivel) {
      const nv = C.niveis.find(x => x.n === novoNivel);
      el.innerHTML = `<div style="display:grid;gap:22px">${barra}
        <div class="hoje-fim nivel-fim">
          <span class="rotulo">Marco</span>
          <h1>Nível ${nv.n} concluído: ${esc(nv.titulo.split(':')[0])}.</h1>
          <p class="texto">${esc(nv.meta || '')}</p>
          ${nv.narracao ? blocoNarracao('nivel-' + nv.n, 'Uma palavra sobre o que você conquistou', nv.narracao) : ''}
          <div class="linha-botoes"><button class="btn primario" type="button" id="nivel-ok">Continuar para o nível ${nv.n + 1 <= 5 ? nv.n + 1 : nv.n} →</button></div>
        </div></div>`;
      $('#nivel-ok').addEventListener('click', () => { estado.niveisVistos.push(novoNivel); salvar(); renderHoje(); });
      return;
    }
    const p = plano[j.passo];
    const rodape = (podeContinuar, textoRepetir) => `<div class="hoje-rodape">
        <span class="aviso" id="hoje-aviso"><span class="cron mono" id="hoje-cron"></span> ${podeContinuar ? 'Etapa feita. Pode seguir.' : 'Faça a etapa; o botão Continuar libera quando ela terminar ou quando o tempo dela se cumprir.'}</span>
        <div class="linha-botoes">${textoRepetir ? `<button class="btn" type="button" id="hoje-repetir">${esc(textoRepetir)}</button>` : ''}
          <button class="btn primario" type="button" id="hoje-continuar" ${podeContinuar ? '' : 'disabled'}>${j.passo + 1 < plano.length ? 'Continuar →' : 'Concluir o dia'}</button></div>
      </div>`;
    const cabPasso = `<div class="aula-cab"><span class="rotulo">Etapa ${j.passo + 1} de ${plano.length} · ${esc(p.titulo)} · ${p.min} min</span><h1>${esc(p.sub)}</h1></div>`;
    const liberar = () => { Jornada.marcar(j.passo); const b = $('#hoje-continuar'); if (b) b.disabled = false; const av = $('#hoje-aviso'); if (av) av.textContent = 'Etapa feita. Pode seguir.'; };
    const ligarRodape = () => {
      $('#hoje-continuar').addEventListener('click', () => { if (cronometro) clearInterval(cronometro); if (playerAtual) { playerAtual.destruir(); playerAtual = null; } j.passo++; salvar(); renderHoje(); window.scrollTo(0, 0); });
      ligarCronometro(j.passo, p.min, () => liberar());
    };

    if (p.tipo === 'corpo' || (p.tipo === 'aula' && AULAS.get(p.aula).tipo === 'guia')) {
      const a = AULAS.get(p.aula);
      const feito = Jornada.feito(j.passo);
      el.innerHTML = `<div style="display:grid;gap:22px">${barra}${cabPasso}
        ${blocoNarracao('aula-' + a.id, 'Explicação', a.narracao)}
        ${figurasHTML(a)}
        <div class="guia"><ol>${a.passos.map(x => `<li><span>${esc(x)}</span></li>`).join('')}</ol></div>
        <div class="linha-botoes"><button class="btn primario" type="button" id="hoje-fiz" ${feito ? 'disabled' : ''}>${feito ? 'Feito' : (p.tipo === 'corpo' ? 'Fiz a rotina de corpo' : 'Fiz esta etapa')}</button></div>
        ${rodape(feito, null)}</div>`;
      $('#hoje-fiz').addEventListener('click', () => {
        registrarSessao({ quando: new Date().toISOString(), dia: hojeStr(), aula: a.id, minutos: p.min, completa: true });
        if (a.tipo === 'guia') { const dias = new Set(estado.sessoes.filter(s => s.aula === a.id).map(s => s.dia)); if (dias.size >= 3) { estado.status[a.id] = { concluida: hojeStr() }; salvar(); } }
        $('#hoje-fiz').disabled = true; $('#hoje-fiz').textContent = 'Feito'; liberar(); renderHoje();
      });
      ligarRodape();
      if (!feito) { fluxoEtapaSimples('aula-' + a.id, a.narracao, p.min); ligarCronometro(j.passo, p.min, () => { const b = $('#hoje-fiz'); if (b && !b.disabled && Fluxo.ligado()) b.click(); }); }
      else if (Fluxo.ligado()) { const b = $('#hoje-continuar'); if (b) setTimeout(() => b.click(), 1500); }
      return;
    }
    if (p.tipo === 'prova') {
      const pr = provaDe(p.nivel);
      const feito = provaPassada(p.nivel);
      if (feito) Jornada.marcar(j.passo);
      const pv = estado.provas[p.nivel] || { itens: {} };
      const aprov = pr.itens.filter(it => pv.itens[it.id]).length;
      el.innerHTML = `<div style="display:grid;gap:22px">${barra}${cabPasso}
        ${blocoNarracao('prova-' + p.nivel, 'Briefing da prova', pr.briefing)}
        <div class="peca-box"><div class="peca-info"><span class="rotulo">Reavaliação do nível ${p.nivel}</span>
          <p class="texto">Todas as aulas do nível ${p.nivel} estão concluídas. Agora cada técnica é reavaliada com 100% das notas e o tempo na meta. ${aprov} de ${pr.itens.length} itens aprovados.</p></div>
          <div class="linha-botoes"><a class="btn primario" href="#prova-${p.nivel}">${aprov ? 'Continuar a prova' : 'Fazer a prova'} →</a></div></div>
        ${rodape(feito, null)}</div>`;
      ligarRodape();
      if (!feito) fluxoEtapaSimples('prova-' + p.nivel, pr.briefing, p.min);
      else if (Fluxo.ligado()) { const b = $('#hoje-continuar'); if (b) setTimeout(() => b.click(), 1500); }
      return;
    }
    if (p.tipo === 'ouvido') {
      const feito = Jornada.feito(j.passo) || Ouvido.feito(p.bloco);
      if (feito && !Jornada.feito(j.passo)) Jornada.marcar(j.passo);
      el.innerHTML = `<div style="display:grid;gap:22px">${barra}${cabPasso}<div id="hoje-ouvido"></div>${rodape(feito, null)}</div>`;
      ligarRodape();
      renderBlocoOuvido(p.bloco, { el: $('#hoje-ouvido'), vista: $('#vista-hoje'), aoFim: () => { liberar(); if (Fluxo.ligado()) { const b = $('#hoje-continuar'); if (b) setTimeout(() => b.click(), 2500); } } });
      if (!feito && Fluxo.ligado()) fluxoEtapaSimples('ouvido-' + p.bloco, OUV.blocos[p.bloco].narracao, p.min);
      return;
    }
    if (p.tipo === 'ouvir') {
      const feito = Jornada.feito(j.passo);
      const o = p.modulo && p.modulo.ouvir;
      el.innerHTML = `<div style="display:grid;gap:22px">${barra}${cabPasso}
        <div class="peca-box"><img class="ilustracao figura-solta" src="img/ouvir.jpg" alt="Ouvir e cantar" loading="lazy" onerror="this.remove()"><div class="peca-info"><span class="rotulo">Para ouvir e cantar junto</span><h3 class="peca-titulo">${esc(o ? o.rotulo : 'A gravação do módulo')}</h3>
          <p class="suave">Chopin mandava os alunos ouvirem cantores. Ouça cinco minutos e cante a melodia junto, mesmo baixinho: é a sua frase que vai nascer disso.</p></div>
          <div class="linha-botoes">${o ? `<a class="btn primario" href="${esc(o.url)}" target="_blank" rel="noopener">Abrir a gravação</a>` : ''}<button class="btn" type="button" id="hoje-fiz" ${feito ? 'disabled' : ''}>${feito ? 'Feito' : 'Ouvi e cantei'}</button></div></div>
        ${rodape(feito, null)}</div>`;
      $('#hoje-fiz').addEventListener('click', () => {
        registrarSessao({ quando: new Date().toISOString(), dia: hojeStr(), aula: 'ouvir', minutos: p.min, completa: true });
        $('#hoje-fiz').disabled = true; $('#hoje-fiz').textContent = 'Feito'; liberar(); renderHoje();
      });
      ligarRodape();
      if (!feito) { fluxoEtapaSimples(p.modulo ? 'modulo-' + p.modulo.n : null, p.modulo ? p.modulo.narracao : '', p.min); ligarCronometro(j.passo, p.min, () => { const b = $('#hoje-fiz'); if (b && !b.disabled && Fluxo.ligado()) b.click(); }); }
      else if (Fluxo.ligado()) { const b = $('#hoje-continuar'); if (b) setTimeout(() => b.click(), 1500); }
      return;
    }
    // aula prática ou peça
    const a0 = AULAS.get(p.aula);
    if (a0.tipo === 'repertorio') {
      const peca = (C.biblioteca || []).find(x => x.id === a0.peca);
      el.innerHTML = `<div style="display:grid;gap:22px">${barra}${cabPasso}<p class="aviso">Carregando a peça…</p></div>`;
      abrirPeca(peca).then(m => {
        if ($('#vista-hoje').hidden) return;
        const { pl, prox, feitas, total } = progressoMusica(m);
        const e = prox;
        const a = aulaDaEtapa(m, pl, e);
        const feito = Jornada.feito(j.passo);
        el.innerHTML = `<div style="display:grid;gap:22px">${barra}${cabPasso}
          <div class="aula-cab"><span class="rotulo">${esc(peca.compositor)} · ${esc(peca.titulo)} · etapa ${e.n} de ${total}</span><h2>${esc(e.titulo)}</h2><p class="texto suave">${esc(dicaEtapa(e, a.bpm))}</p></div>
          ${blocoNarracao('aula-' + a0.id, 'Guia de estudo da peça', a0.narracao)}
          ${htmlPlayer(a)}<div id="resultado"></div>
          <div class="criterio"><span class="rotulo">Para passar</span><p>${esc(a.criterio)}</p><div class="concluir-manual"><button class="btn" type="button" data-concluir="${a.id}">✓ Marcar como concluída e seguir</button><small>Para quando você já treinou bastante e quer seguir sem a aprovação do site. A aula fica marcada como concluída por você, e dá para refazer depois.</small></div></div>
          ${rodape(feito, 'Repetir a etapa')}</div>`;
        montarPlayer(a, { aoResultado: () => liberar(), aoPassar: () => $('#hoje-continuar') && $('#hoje-continuar').click(), ultimo: j.passo + 1 >= plano.length });
        $('#hoje-repetir').addEventListener('click', () => { if (playerAtual) { playerAtual.reiniciar(); $('#resultado').innerHTML = ''; } });
        ligarRodape();
      }).catch(err => { el.innerHTML = `<div style="display:grid;gap:22px">${barra}${cabPasso}<p class="aviso">Não consegui carregar a peça (${esc(err.message)}).</p>${rodape(true, null)}</div>`; ligarRodape(); });
      return;
    }
    const a = a0;
    const feito = Jornada.feito(j.passo) || statusAula(a.id) === 'ok';
    el.innerHTML = `<div style="display:grid;gap:22px">${barra}${cabPasso}
      ${a.tipo === 'pratica' ? blocoAulaGuiada(a) : blocoNarracao('aula-' + a.id, 'Explicação da aula', a.narracao)}
      ${figurasHTML(a)}
      ${htmlPlayer(a)}<div id="resultado"></div>
      <div class="aula-info"><div><h3>Passo a passo</h3><ol>${a.passos.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
        <div><h3>O que observar</h3><ul>${a.foco.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="criterio"><span class="rotulo">Para passar</span><p>${esc(a.criterio)}</p><div class="concluir-manual"><button class="btn" type="button" data-concluir="${a.id}">✓ Marcar como concluída e seguir</button><small>Para quando você já treinou bastante e quer seguir sem a aprovação do site. A aula fica marcada como concluída por você, e dá para refazer depois.</small></div></div></div></div>
      ${rodape(feito, 'Repetir o exercício')}</div>`;
    montarPlayer(a, { aoResultado: () => liberar(), aoPassar: () => $('#hoje-continuar') && $('#hoje-continuar').click(), ultimo: j.passo + 1 >= plano.length });
    $('#hoje-repetir').addEventListener('click', () => { if (playerAtual) { playerAtual.reiniciar(); $('#resultado').innerHTML = ''; } });
    ligarRodape();
  }
  // etapas sem player (corpo, leitura-guia, ouvir): explicação automática e avanço quando o tempo da etapa se cumpre
  function fluxoEtapaSimples(idNarr, texto, minutos) {
    if (!Fluxo.ligado()) return;
    Fluxo.quandoPuder(async () => {
      Fluxo.parar(); Fluxo.cancelado = false; Fluxo.ativo = true;
      guiado(true);
      rolar($('.figuras') || $('.peca-box') || $('.guia'), 'start');
      if (idNarr) await Fluxo.falar(idNarr, texto);
    });
  }

  /* ------------------------------------------------------------ voz: altura cantada pelo microfone (autocorrelação) */
  const Voz = {
    stream: null, fonte: null, analisador: null, raf: null, buf: null,
    async iniciar(cb) {
      const ctx = Som.iniciar(); if (!ctx || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
      try {
        if (!this.stream) this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true }, video: false });
      } catch (e) { return false; }
      if (!this.analisador) {
        this.fonte = ctx.createMediaStreamSource(this.stream);
        this.analisador = ctx.createAnalyser(); this.analisador.fftSize = 2048;
        this.fonte.connect(this.analisador); // não liga à saída: sem retorno nos alto-falantes
        this.buf = new Float32Array(this.analisador.fftSize);
      }
      let ultimo = 0;
      const passo = () => {
        const agora = performance.now();
        if (agora - ultimo < 30) { this.raf = requestAnimationFrame(passo); return; }
        ultimo = agora;
        this.analisador.getFloatTimeDomainData(this.buf);
        const r = this.altura(this.buf, ctx.sampleRate);
        cb(r.midi, r.rms);
        this.raf = requestAnimationFrame(passo);
      };
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(passo);
      return true;
    },
    parar() {
      if (this.raf) cancelAnimationFrame(this.raf); this.raf = null;
      if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
      if (this.fonte) { try { this.fonte.disconnect(); } catch (e) { /* nada */ } }
      this.fonte = null; this.analisador = null;
    },
    // autocorrelação normalizada, voz entre 70 e 1000 Hz; devolve midi fracionário ou null
    altura(b, taxa) {
      const n = b.length; let rms = 0;
      for (let i = 0; i < n; i++) rms += b[i] * b[i];
      rms = Math.sqrt(rms / n);
      if (rms < 0.012) return { midi: null, rms };
      const minLag = Math.floor(taxa / 1000), maxLag = Math.floor(taxa / 70);
      let melhor = -1, melhorV = 0;
      const corr = new Float32Array(maxLag + 1);
      for (let lag = minLag; lag <= maxLag; lag++) {
        let s = 0, e1 = 0, e2 = 0;
        for (let i = 0; i < n - lag; i++) { s += b[i] * b[i + lag]; e1 += b[i] * b[i]; e2 += b[i + lag] * b[i + lag]; }
        corr[lag] = s / (Math.sqrt(e1 * e2) + 1e-9);
      }
      // primeiro pico acima de 0.85 (evita pegar o dobro do período)
      for (let lag = minLag + 1; lag < maxLag; lag++) {
        if (corr[lag] > corr[lag - 1] && corr[lag] >= corr[lag + 1] && corr[lag] > 0.85) { melhor = lag; melhorV = corr[lag]; break; }
      }
      if (melhor < 0) { for (let lag = minLag; lag <= maxLag; lag++) if (corr[lag] > melhorV) { melhorV = corr[lag]; melhor = lag; } if (melhorV < 0.6) return { midi: null, rms }; }
      // refinamento parabólico
      const a = corr[melhor - 1] || 0, c = corr[melhor + 1] || 0, bb = corr[melhor];
      const ajuste = (a - c) / (2 * (a - 2 * bb + c) || 1);
      const f = taxa / (melhor + (isFinite(ajuste) ? ajuste : 0));
      return { midi: 69 + 12 * Math.log2(f / 440), rms };
    }
  };

  /* ------------------------------------------------------------ treino de ouvido: rotina diária à parte dos 45 minutos */
  const OUV = C.ouvido || null;
  const NOME_INTERVALO = { 1: 'segunda menor', 2: 'segunda maior', 3: 'terça menor', 4: 'terça maior', 5: 'quarta justa', 6: 'trítono', 7: 'quinta justa', 8: 'sexta menor', 9: 'sexta maior', 10: 'sétima menor', 11: 'sétima maior', 12: 'oitava' };
  const Ouvido = {
    get dados() { if (!estado.ouvido || typeof estado.ouvido !== 'object') estado.ouvido = { nivel: 1, dias: {}, pecas: {}, peca: null }; return estado.ouvido; },
    get nivel() { return clamp(this.dados.nivel || 1, 1, 5); },
    hoje() { const d = this.dados; return d.dias[hojeStr()] || (d.dias[hojeStr()] = {}); },
    feito(bloco) { return !!this.hoje()[bloco]; },
    registrar(bloco, r) {
      this.hoje()[bloco] = Object.assign({ quando: new Date().toISOString(), nivel: this.nivel }, r);
      this.subirNivel(); salvar();
      registrarSessao({ quando: new Date().toISOString(), dia: hojeStr(), aula: 'ouvido:' + bloco, minutos: OUV.blocos[bloco].min, completa: true, ouvido: true });
    },
    // três dias com 85% nos intervalos e no ditado, no nível atual: sobe (até 5)
    subirNivel() {
      const d = this.dados; const dias = Object.keys(d.dias).sort().slice(-3);
      if (dias.length < 3 || d.nivel >= 5) return;
      const ok = dias.every(k => { const x = d.dias[k]; const p = b => x[b] && x[b].total && x[b].acertos / x[b].total >= 0.85 && (x[b].nivel || 1) === d.nivel; return p('intervalos') && p('ditado'); });
      if (ok) { d.nivel = (d.nivel || 1) + 1; d.subiuEm = hojeStr(); }
    },
    sequencia() { // dias seguidos com os três blocos
      let n = 0; const d = new Date();
      for (let i = 0; i < 400; i++) { const x = this.dados.dias[hojeStr(d)]; if (x && x.intervalos && x.ditado && x.tirar && x.cantar) n++; else if (i > 0) break; d.setDate(d.getDate() - 1); }
      return n;
    },
    intervalosDoNivel(n) {
      const base = n >= 3 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : n === 2 ? [2, 3, 4, 5, 7, 9, 12] : [2, 4, 7, 12];
      return base;
    }
  };
  // teclado clicável: funciona com o piano MIDI e também com o dedo na tela
  function tecladoOuvido(cv, lo, hi, aoTocar) {
    let marcas = new Map();
    const pintar = () => { const { ctx, w, h } = prepararCanvas(cv); ctx.clearRect(0, 0, w, h); desenharTeclado(ctx, geometria(lo, hi, w), lo, hi, 0, h, marcas, {}); };
    const ro = new ResizeObserver(pintar); ro.observe(cv);
    cv.addEventListener('pointerdown', e => {
      const r = cv.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
      const geo = geometria(lo, hi, r.width);
      let achou = null;
      for (let m = lo; m <= hi; m++) { const p = geo.pos.get(m); if (p && p.preta && x >= p.x && x <= p.x + p.w && y <= r.height * 0.62) achou = m; }
      if (achou === null) for (let m = lo; m <= hi; m++) { const p = geo.pos.get(m); if (p && !p.preta && x >= p.x && x <= p.x + p.w) achou = m; }
      if (achou !== null) aoTocar(achou);
    });
    return { pintar, set(m) { marcas = m; pintar(); }, get marcas() { return marcas; }, destruir() { ro.disconnect(); } };
  }
  function tocarSequencia(notas, bpm, ganho = 0.75) {
    const ctx = Som.iniciar(); if (!ctx) return 0;
    const t0 = ctx.currentTime + 0.08, seg = 60 / bpm;
    let fim = 0;
    notas.forEach(n => { Som.nota(n.m, t0 + n.t * seg, Math.max(0.15, n.d * seg * 0.95), n.v ?? ganho); fim = Math.max(fim, (n.t + n.d) * seg); });
    return fim * 1000 + 150;
  }
  // escuta o piano (ou o teclado da tela) até juntar n notas ou até o silêncio
  function capturarNotas(n, cb, teclado) {
    let notas = [], timer = null, ativo = true;
    const fim = () => { if (!ativo) return; ativo = false; Midi.ouvintes.delete(ouv); if (timer) clearTimeout(timer); cb(notas); };
    const entra = m => {
      if (!ativo) return;
      notas.push(m); if (teclado) { const mk = new Map(teclado.marcas); mk.set(m, { cor: css('--press'), rotulo: NOMES[m % 12], textoCor: '#10121a' }); teclado.set(mk); }
      if (timer) clearTimeout(timer);
      if (notas.length >= n) { timer = setTimeout(fim, 120); }
      else timer = setTimeout(fim, 2600);
    };
    const ouv = (tipo, m) => { if (tipo === 'on') entra(m); };
    Midi.ouvintes.add(ouv);
    return { entra, cancelar() { ativo = false; Midi.ouvintes.delete(ouv); if (timer) clearTimeout(timer); }, get notas() { return notas; } };
  }
  const sorteio = arr => arr[Math.floor(Math.random() * arr.length)];
  const ESCALAS = { 'Dó maior': [0, 2, 4, 5, 7, 9, 11], 'Sol maior': [7, 9, 11, 0, 2, 4, 6], 'Fá maior': [5, 7, 9, 10, 0, 2, 4], 'Ré maior': [2, 4, 6, 7, 9, 11, 1], 'Lá menor': [9, 11, 0, 2, 4, 5, 7], 'Mi menor': [4, 6, 7, 9, 11, 0, 2] };
  function fraseDitado(nivel) {
    const nomes = nivel <= 2 ? ['Dó maior'] : nivel <= 3 ? ['Dó maior', 'Sol maior', 'Fá maior'] : Object.keys(ESCALAS);
    const tom = sorteio(nomes), graus = ESCALAS[tom];
    const tam = nivel === 1 ? 3 + Math.floor(Math.random() * 2) : nivel === 2 ? 4 + Math.floor(Math.random() * 2) : nivel === 3 ? 5 + Math.floor(Math.random() * 2) : nivel === 4 ? 6 + Math.floor(Math.random() * 2) : 7 + Math.floor(Math.random() * 2);
    const salto = nivel === 1 ? 1 : nivel === 2 ? 2 : nivel === 3 ? 3 : 4;
    // notas da escala numa faixa de uma oitava e meia a partir do Dó central
    const escala = []; for (let m = 57; m <= 84; m++) if (graus.includes(m % 12)) escala.push(m);
    let i = escala.findIndex(m => m >= 60 && m % 12 === graus[0]); if (i < 0) i = 5;
    const seq = [escala[i]];
    for (let k = 1; k < tam; k++) {
      let passo = Math.floor(Math.random() * (2 * salto + 1)) - salto; if (passo === 0) passo = Math.random() < 0.5 ? 1 : -1;
      i = clamp(i + passo, 2, escala.length - 3); seq.push(escala[i]);
    }
    const ritmo = nivel >= 4;
    let t = 0; const notas = seq.map((m, k) => { const d = ritmo && k === seq.length - 1 ? 2 : (ritmo && Math.random() < 0.25 ? 0.5 : 1); const n = { m, t, d }; t += d; return n; });
    return { tom, notas, bpm: 84 };
  }
  function compararSeq(esperado, tocado) {
    const n = esperado.length; const certos = []; let acertos = 0;
    for (let i = 0; i < n; i++) { const ok = tocado[i] === esperado[i]; certos.push(ok); if (ok) acertos++; }
    let oitava = 0;
    if (acertos < n && tocado.length >= n) { const dif = tocado[0] - esperado[0]; if (dif !== 0 && dif % 12 === 0 && esperado.every((m, i) => tocado[i] === m + dif)) oitava = dif / 12; }
    return { acertos, certos, oitava, completo: tocado.length >= n };
  }
  function renderOuvido(sub) {
    const el = $('#vista-ouvido'); if (!OUV) { el.innerHTML = '<p class="suave">Treino de ouvido indisponível nesta versão.</p>'; return; }
    if (playerAtual) { playerAtual.destruir(); playerAtual = null; }
    if (sub && OUV.blocos[sub]) return renderBlocoOuvido(sub);
    const d = Ouvido.dados, hoje = Ouvido.hoje(), seq = Ouvido.sequencia();
    const nivelTxt = ['', 'Intervalos grandes, frases curtas e por grau conjunto', 'Entram terças menores, quartas e sextas; frases de 4 a 5 notas', 'Todos os intervalos; frases com saltos e em Sol e Fá maior', 'Intervalos descendentes, ritmo nas frases, modo menor', 'Dois sons juntos (harmônico) e frases longas'][Ouvido.nivel];
    const cards = Object.entries(OUV.blocos).map(([k, b]) => {
      const r = hoje[k];
      const extra = k === 'tirar' && d.peca && d.pecas[d.peca] ? `<p class="aviso">${esc((C.biblioteca.find(p => p.id === d.peca) || {}).titulo || '')}: frase ${(d.pecas[d.peca].frase || 0) + 1}${d.pecas[d.peca].total ? ' de ' + d.pecas[d.peca].total : ''}${d.pecas[d.peca].completa ? ' · completa' : ''}</p>` : '';
      return `<article class="peca-card ouvido-card ${r ? 'feito' : ''}">
        <div><span class="rotulo">${b.min} min${r ? ' · feito hoje' : ''}</span><h3>${esc(b.titulo)}</h3><p class="aviso">${esc(b.texto)}</p>${extra}</div>
        ${r && r.total ? `<p class="aviso"><b>${r.acertos} de ${r.total}</b> ${k === 'tirar' ? 'frases' : 'certas'} hoje</p>` : ''}
        <div class="linha-botoes"><a class="btn ${r ? '' : 'primario'}" href="#ouvido-${k}">${r ? 'Fazer de novo' : 'Começar'} →</a></div>
      </article>`;
    }).join('');
    el.innerHTML = `<div style="display:grid;gap:22px">
      <div class="aula-cab"><span class="rotulo">À parte dos ${Jornada.limite} minutos · não cansa a mão</span><h1>${esc(OUV.titulo)}</h1><p class="texto">${esc(OUV.texto)}</p>
        <div class="meta"><span>Nível de ouvido ${Ouvido.nivel} de 5</span><span>${seq} dia${seq === 1 ? '' : 's'} seguido${seq === 1 ? '' : 's'}</span><span>${Object.values(hoje).filter(Boolean).length} de ${Object.keys(OUV.blocos).length} blocos hoje</span></div>
        <p class="aviso">${esc(nivelTxt)}. O nível sobe depois de três dias com 85% de acerto nos intervalos e no ditado.</p></div>
      ${blocoNarracao('ouvido', 'Por que treinar o ouvido', OUV.narracao)}
      <div class="biblioteca ouvido-blocos">${cards}</div>
      <p class="aviso">Funciona com o piano MIDI e também tocando no teclado da tela. ${Midi.estado === 'conectado' ? 'Piano conectado.' : 'Sem piano conectado: use o teclado da tela ou toque em “Conectar piano” no topo.'}</p>
    </div>`;
  }
  function renderBlocoOuvido(bloco, opts = {}) {
    const el = opts.el || $('#vista-ouvido'); const b = OUV.blocos[bloco]; const nivel = Ouvido.nivel;
    const embutido = !!opts.el;
    el.innerHTML = `<div style="display:grid;gap:18px">
      ${embutido ? `<p class="texto">${esc(b.texto)}</p>` : `<div class="aula-cab"><span class="rotulo">Treino de ouvido · nível ${nivel}</span><h1>${esc(b.titulo)}</h1><p class="texto">${esc(b.texto)}</p></div>`}
      ${blocoNarracao('ouvido-' + bloco, 'Como fazer', b.narracao)}
      <div class="ouvido-painel" id="ouvido-painel">
        <div class="ouvido-topo"><span class="rotulo" id="ouv-rotulo">Preparando…</span><span class="mono" id="ouv-placar"></span></div>
        <div class="palco ouvido-palco"><canvas id="cv-ouvido" aria-label="Teclado: toque aqui ou no piano"></canvas></div>
        <div class="treinador"><div class="tr-msg" id="ouv-msg" aria-live="assertive">Toque em <b>Ouvir</b> para começar.</div></div>
        <div class="linha-botoes" id="ouv-botoes"></div>
      </div>
      ${embutido ? '' : '<div class="linha-botoes"><a class="btn" href="#ouvido">← Voltar ao treino de ouvido</a></div>'}
    </div>`;
    const cv = $('#cv-ouvido'), msg = $('#ouv-msg'), rot = $('#ouv-rotulo'), placar = $('#ouv-placar'), bot = $('#ouv-botoes');
    const lo = 48, hi = 84;
    let captura = null, destruido = false;
    const teclado = tecladoOuvido(cv, lo, hi, m => { Som.iniciar(); Som.nota(m, Som.ctx.currentTime, 0.4, 0.7); if (captura) captura.entra(m); });
    const limpar = () => { if (captura) captura.cancelar(); captura = null; };
    const obs = new MutationObserver(() => { if (!document.body.contains(cv)) { destruido = true; limpar(); teclado.destruir(); obs.disconnect(); } });
    obs.observe(opts.vista || $('#vista-ouvido'), { childList: true });
    const botoes = lista => { bot.innerHTML = lista.map(([id, txt, prim]) => `<button class="btn ${prim ? 'primario' : ''}" type="button" data-ouv="${id}">${txt}</button>`).join(''); };
    const marcar = pares => { const mk = new Map(); pares.forEach(([m, cor, r]) => mk.set(m, { cor: css(cor), rotulo: r ?? NOMES[m % 12], textoCor: cor === '--ok' || cor === '--bad' ? '#ffffff' : '#10121a' })); teclado.set(mk); };
    const dizer = (html, tipo) => { msg.innerHTML = html; msg.dataset.tipo = tipo || ''; };
    const falar = ids => { if (estado.prefs.treinadorVoz === false) return; ids.forEach(id => Fluxo.falar('coach-' + id, (C.coach || {})[id] || '').catch(() => {})); };

    /* ---------- intervalos ---------- */
    if (bloco === 'intervalos') {
      const TOTAL = 10; let k = 0, acertos = 0, atual = null, tentativa = 0, respondidas = 0;
      const nova = () => {
        if (destruido) return;
        if (k >= TOTAL) return terminar();
        const lista = Ouvido.intervalosDoNivel(nivel);
        const iv = sorteio(lista); const desce = nivel >= 4 && Math.random() < 0.5; const harm = nivel >= 5 && Math.random() < 0.5;
        const ref = 55 + Math.floor(Math.random() * 18); const alvo = desce ? ref - iv : ref + iv;
        atual = { ref, alvo, iv, desce, harm }; tentativa = 0; k++;
        rot.textContent = `Pergunta ${k} de ${TOTAL}`; placar.textContent = `${acertos} certas`;
        marcar([[ref, '--accent', NOMES[ref % 12]]]);
        dizer(`A nota acesa é <b>${esc(nomeMidi(ref))}</b>. Ouça as duas notas e toque a segunda${desce ? ' (ela está abaixo)' : ''}.`);
        botoes([['ouvir', '▶ Ouvir de novo'], ['pular', 'Pular'], ['parar', 'Parar']]);
        tocar(); escutar();
      };
      const tocar = () => { const { ref, alvo, harm } = atual; tocarSequencia(harm ? [{ m: ref, t: 0, d: 1.6 }, { m: alvo, t: 0, d: 1.6 }] : [{ m: ref, t: 0, d: 0.9 }, { m: alvo, t: 1, d: 1.2 }], 72); };
      const escutar = () => {
        limpar();
        captura = capturarNotas(1, notas => {
          const m = notas[0]; if (m === undefined || destruido) return;
          const { ref, alvo, iv } = atual;
          if (m === ref) { dizer('Essa é a nota de referência. Agora toque a <b>segunda</b> nota.'); marcar([[ref, '--accent', NOMES[ref % 12]]]); escutar(); return; }
          const dist = Math.abs(m - ref); const certa = m === alvo || (dist % 12 === iv % 12 && Math.sign(m - ref) === Math.sign(alvo - ref) && iv !== 12);
          if (certa) {
            acertos++; respondidas++; placar.textContent = `${acertos} certas`;
            marcar([[ref, '--accent', NOMES[ref % 12]], [alvo, '--ok', NOMES[alvo % 12]]]);
            dizer(`<b>Certo.</b> ${esc(nomeMidi(ref))} → ${esc(nomeMidi(alvo))}: ${NOME_INTERVALO[iv]}${m !== alvo ? ' (em outra oitava, vale)' : ''}.`, 'ok');
            falar(['bem']); setTimeout(nova, 1500);
          } else {
            tentativa++;
            marcar([[ref, '--accent', NOMES[ref % 12]], [m, '--bad', NOMES[m % 12]]]);
            const dica = tentativa >= 2 ? ` A resposta era <b>${esc(nomeMidi(alvo))}</b>: ${NOME_INTERVALO[iv]}.` : ` Você tocou ${NOME_INTERVALO[Math.min(12, dist)] || 'mais de uma oitava'}; era ${NOME_INTERVALO[iv]}. Ouça de novo e tente mais uma vez.`;
            dizer(`<b>Não foi essa.</b>${dica}`, 'erro');
            if (tentativa >= 2) { respondidas++; marcar([[ref, '--accent', NOMES[ref % 12]], [alvo, '--ok', NOMES[alvo % 12]], [m, '--bad', NOMES[m % 12]]]); tocarSequencia([{ m: ref, t: 0, d: 0.9 }, { m: alvo, t: 1, d: 1.2 }], 72); setTimeout(nova, 2600); }
            else { setTimeout(() => { tocar(); escutar(); }, 900); }
          }
        }, null);
      };
      const terminar = () => {
        limpar(); const total = Math.max(respondidas, acertos); const r = { acertos, total: Math.max(total, 1) };
        Ouvido.registrar('intervalos', r);
        rot.textContent = 'Bloco concluído'; teclado.set(new Map());
        dizer(`<b>${acertos} de ${total}</b> intervalos certos${acertos / Math.max(total, 1) >= 0.85 ? ': ótimo ouvido hoje' : '. Amanhã de novo; o ouvido cresce com a repetição'}.`, 'ok');
        if (opts.aoFim) opts.aoFim();
        botoes(embutido ? [['denovo', 'Fazer de novo']] : [['voltar', 'Voltar ao treino de ouvido', true], ['denovo', 'Fazer de novo']]);
      };
      bot.addEventListener('click', e => {
        const b = e.target.closest('[data-ouv]'); if (!b) return;
        if (b.dataset.ouv === 'comecar') nova();
        if (b.dataset.ouv === 'ouvir') tocar();
        if (b.dataset.ouv === 'pular') nova();
        if (b.dataset.ouv === 'parar') terminar();
        if (b.dataset.ouv === 'voltar') location.hash = 'ouvido';
        if (b.dataset.ouv === 'denovo') { k = 0; acertos = 0; nova(); }
      });
      botoes([['comecar', '▶ Ouvir', true]]);
      return;
    }

    /* ---------- ditado melódico ---------- */
    if (bloco === 'ditado') {
      const TOTAL = 6; let k = 0, acertos = 0, frase = null, ouvidas = 0, respondidas = 0;
      const nova = () => {
        if (destruido) return;
        if (k >= TOTAL) return terminar();
        frase = fraseDitado(nivel); ouvidas = 0; k++;
        rot.textContent = `Frase ${k} de ${TOTAL} · ${frase.tom} · ${frase.notas.length} notas`; placar.textContent = `${acertos} certas`;
        marcar([[frase.notas[0].m, '--accent', NOMES[frase.notas[0].m % 12]]]);
        dizer(`Começa em <b>${esc(nomeMidi(frase.notas[0].m))}</b>, ${frase.notas.length} notas. Ouça até o fim e toque de volta.`);
        botoes([['ouvir', '▶ Ouvir de novo (3)'], ['resposta', 'Mostrar resposta'], ['pular', 'Pular'], ['parar', 'Parar']]);
        tocar(); escutar();
      };
      const tocar = () => { if (ouvidas >= 3) { dizer('Já foram as três vezes. Toque o que lembra; o site mostra onde errou.'); return; } ouvidas++; const b = bot.querySelector('[data-ouv="ouvir"]'); if (b) b.textContent = `▶ Ouvir de novo (${3 - ouvidas})`; tocarSequencia(frase.notas, frase.bpm); };
      const escutar = () => {
        limpar();
        captura = capturarNotas(frase.notas.length, notas => {
          if (destruido) return;
          const esperado = frase.notas.map(n => n.m); const r = compararSeq(esperado, notas);
          const pares = esperado.map((m, i) => [m, r.certos[i] || r.oitava ? '--ok' : '--bad', NOMES[m % 12]]);
          notas.forEach((m, i) => { if (i < esperado.length && !r.certos[i] && !r.oitava) pares.push([m, '--bad', NOMES[m % 12]]); });
          marcar(pares);
          if (r.acertos === esperado.length || r.oitava) {
            acertos++; respondidas++; placar.textContent = `${acertos} certas`;
            dizer(`<b>Certa.</b> ${esperado.map(m => NOMES[m % 12]).join(' ')}${r.oitava ? ' (uma oitava ' + (r.oitava > 0 ? 'acima' : 'abaixo') + ', vale)' : ''}.`, 'ok');
            falar(['bem']); setTimeout(nova, 1800);
          } else {
            const erradas = esperado.map((m, i) => (!r.certos[i] ? `nota ${i + 1} era ${NOMES[m % 12]}${notas[i] !== undefined ? ', você tocou ' + NOMES[notas[i] % 12] : ', faltou'}` : null)).filter(Boolean);
            dizer(`<b>${r.acertos} de ${esperado.length}.</b> ${esc(erradas.slice(0, 3).join('; '))}${erradas.length > 3 ? '…' : ''}. ${ouvidas < 3 ? 'Ouça de novo e tente outra vez.' : 'Toque mais uma vez olhando as teclas acesas.'}`, 'erro');
            setTimeout(() => { if (ouvidas < 3) tocar(); escutar(); }, 1200);
          }
        }, null);
      };
      const terminar = () => {
        limpar(); const total = Math.max(respondidas, acertos); Ouvido.registrar('ditado', { acertos, total: Math.max(total, 1) });
        rot.textContent = 'Bloco concluído'; teclado.set(new Map());
        dizer(`<b>${acertos} de ${total}</b> frases certas${acertos / Math.max(total, 1) >= 0.85 ? ': ótimo' : '. O ditado cresce devagar; amanhã de novo'}.`, 'ok');
        if (opts.aoFim) opts.aoFim();
        botoes(embutido ? [['denovo', 'Fazer de novo']] : [['voltar', 'Voltar ao treino de ouvido', true], ['denovo', 'Fazer de novo']]);
      };
      bot.addEventListener('click', e => {
        const b = e.target.closest('[data-ouv]'); if (!b) return;
        if (b.dataset.ouv === 'comecar') nova();
        if (b.dataset.ouv === 'ouvir') tocar();
        if (b.dataset.ouv === 'resposta') { respondidas++; marcar(frase.notas.map(n => [n.m, '--ok', NOMES[n.m % 12]])); dizer(`Resposta: <b>${frase.notas.map(n => NOMES[n.m % 12]).join(' ')}</b>. Toque junto com as teclas acesas e vá para a próxima.`); ouvidas = 3; tocarSequencia(frase.notas, frase.bpm); }
        if (b.dataset.ouv === 'pular') nova();
        if (b.dataset.ouv === 'parar') terminar();
        if (b.dataset.ouv === 'voltar') location.hash = 'ouvido';
        if (b.dataset.ouv === 'denovo') { k = 0; acertos = 0; nova(); }
      });
      botoes([['comecar', '▶ Ouvir', true]]);
      return;
    }

    /* ---------- tirar de ouvido ---------- */
    if (bloco === 'tirar') {
      const d = Ouvido.dados; const lista = (C.biblioteca || []).filter(p => p.arquivo);
      const nivelCurso = Math.max(1, ...C.niveis.filter(n => n.n > 1 && provaPassada(n.n - 1)).map(n => n.n), 1);
      const sugerida = () => { const emAndamento = lista.find(p => musicaDaPeca(p.id) && !(d.pecas[p.id] || {}).completa); return (emAndamento || lista.filter(p => p.nivel <= nivelCurso && !(d.pecas[p.id] || {}).completa)[0] || lista[0]).id; };
      if (!d.peca || !lista.find(p => p.id === d.peca)) d.peca = sugerida();
      const TAM = [0, 4, 5, 6, 8, 10][nivel];
      let musica = null, melodia = [], frases = [], prog = null, acertos = 0, feitas = 0, ouvidas = 0;
      const selHTML = `<label class="aviso" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">Peça: <select id="ouv-peca">${lista.map(p => `<option value="${esc(p.id)}" ${p.id === d.peca ? 'selected' : ''}>${esc(p.titulo)} · nível ${p.nivel}${(d.pecas[p.id] || {}).completa ? ' ✓' : ''}</option>`).join('')}</select></label>`;
      $('#ouvido-painel').insertAdjacentHTML('afterbegin', selHTML);
      $('#ouv-peca').addEventListener('change', e => { d.peca = e.target.value; salvar(); carregar(); });
      const carregar = async () => {
        limpar(); const peca = lista.find(p => p.id === d.peca); if (!peca) return;
        rot.textContent = 'Carregando a peça…'; dizer('Um instante.');
        try { musica = await abrirPeca(peca); } catch (err) { dizer('Não consegui carregar a peça (' + esc(err.message) + ').', 'erro'); return; }
        if (destruido) return;
        const cfg = Object.assign({}, musica.config, { nivel: 'simples' });
        melodia = notasDaMao({ midi: musica.midi, config: cfg }, cfg.md || cfg.me, 'D');
        frases = []; for (let i = 0; i < melodia.length; i += TAM) frases.push(melodia.slice(i, i + TAM));
        prog = d.pecas[peca.id] = d.pecas[peca.id] || { frase: 0, total: frases.length };
        prog.total = frases.length; if (prog.frase >= frases.length) { prog.frase = frases.length; prog.completa = true; }
        salvar();
        if (prog.completa) { rot.textContent = `${peca.titulo} · completa`; dizer(`<b>Você já tirou esta peça inteira de ouvido.</b> Escolha outra na lista, ou recomece esta do início.`, 'ok'); botoes([['recomecar', 'Recomeçar esta peça'], ['voltar', 'Voltar ao treino de ouvido', true]]); teclado.set(new Map()); return; }
        rot.textContent = `${peca.titulo} · frase ${prog.frase + 1} de ${frases.length}`;
        dizer(`Melodia da mão direita, ${frases[prog.frase].length} notas. A primeira nota está acesa. Toque em <b>Ouvir</b>.`);
        marcar([[frases[prog.frase][0].m, '--accent', frases[prog.frase][0].n]]);
        botoes([['ouvir', '▶ Ouvir a frase', true], ['contexto', '▶ Com a frase anterior'], ['resposta', 'Mostrar resposta'], ['pular', 'Pular esta frase'], ['parar', 'Encerrar por hoje']]);
      };
      const fraseAtual = () => frases[prog.frase];
      const tocarFrase = comAnterior => {
        const f = fraseAtual(); if (!f) return; ouvidas++;
        const ant = comAnterior && prog.frase > 0 ? frases[prog.frase - 1] : [];
        const notas = [...ant, ...f]; const t0 = notas[0].t;
        tocarSequencia(notas.map(n => ({ m: n.m, t: n.t - t0, d: n.d, v: Math.max(0.5, n.v) })), Math.round(musica.midi.bpm * 0.75));
        escutar();
      };
      const escutar = () => {
        limpar(); const f = fraseAtual(); if (!f) return;
        captura = capturarNotas(f.length, notas => {
          if (destruido) return;
          const esperado = f.map(n => n.m); const r = compararSeq(esperado, notas);
          const pares = esperado.map((m, i) => [m, r.certos[i] || r.oitava ? '--ok' : '--bad', f[i].n]);
          notas.forEach((m, i) => { if (i < esperado.length && !r.certos[i] && !r.oitava) pares.push([m, '--bad', NOMES[m % 12]]); });
          marcar(pares);
          if (r.acertos === esperado.length || r.oitava) {
            acertos++; feitas++; prog.frase++; if (prog.frase >= frases.length) prog.completa = true; salvar();
            dizer(`<b>Frase certa.</b> ${f.map(n => n.n).join(' ')}. ${prog.completa ? 'Peça completa!' : 'Vem a próxima.'}`, 'ok'); falar(['bem']);
            placar.textContent = `${acertos} frase${acertos === 1 ? '' : 's'} hoje`;
            setTimeout(() => { if (prog.completa) terminar(); else { ouvidas = 0; carregar(); setTimeout(() => tocarFrase(false), 600); } }, 1800);
          } else {
            feitas += 0;
            const erradas = esperado.map((m, i) => (!r.certos[i] ? `nota ${i + 1} era ${f[i].n}${notas[i] !== undefined ? ', você tocou ' + NOMES[notas[i] % 12] : ', faltou'}` : null)).filter(Boolean);
            dizer(`<b>${r.acertos} de ${esperado.length}.</b> ${esc(erradas.slice(0, 3).join('; '))}${erradas.length > 3 ? '…' : ''}. Ouça de novo quantas vezes precisar.`, 'erro');
            escutar();
          }
        }, null);
      };
      const terminar = () => {
        limpar(); Ouvido.registrar('tirar', { acertos, total: Math.max(acertos, 1), frases: acertos, peca: d.peca });
        rot.textContent = 'Bloco concluído'; teclado.set(new Map());
        dizer(`<b>${acertos} frase${acertos === 1 ? '' : 's'}</b> tirada${acertos === 1 ? '' : 's'} de ouvido hoje${prog && prog.completa ? '. Peça completa' : ''}. O progresso fica salvo para amanhã.`, 'ok');
        if (opts.aoFim) opts.aoFim();
        botoes(embutido ? [['continuar', 'Continuar mais um pouco']] : [['voltar', 'Voltar ao treino de ouvido', true], ['continuar', 'Continuar mais um pouco']]);
      };
      bot.addEventListener('click', e => {
        const b = e.target.closest('[data-ouv]'); if (!b) return;
        const q = b.dataset.ouv;
        if (q === 'ouvir') tocarFrase(false);
        if (q === 'contexto') tocarFrase(true);
        if (q === 'resposta') { const f = fraseAtual(); if (f) { marcar(f.map(n => [n.m, '--ok', n.n])); dizer(`Resposta: <b>${f.map(n => n.n).join(' ')}</b>. Toque junto; quando sair certa, ela conta.`); tocarFrase(false); } }
        if (q === 'pular') { if (prog) { prog.frase++; if (prog.frase >= frases.length) prog.completa = true; salvar(); carregar(); } }
        if (q === 'parar') terminar();
        if (q === 'continuar') carregar();
        if (q === 'recomecar') { if (prog) { prog.frase = 0; prog.completa = false; salvar(); carregar(); } }
        if (q === 'voltar') location.hash = 'ouvido';
      });
      carregar();
      return;
    }
    /* ---------- cantar: afinador pelo microfone ---------- */
    if (bloco === 'cantar') {
      teclado.destruir();
      const TOTAL = 8; let k = 0, acertos = 0, item = null, loop = null, estadoVoz = 'parado', notasCantadas = [], atualNota = null, silencioDesde = 0;
      const cents = (a, b) => (a - b) * 100;
      const desenhar = (midiF, alvo, est) => {
        const { ctx, w, h } = prepararCanvas(cv); ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = css('--stage'); ctx.fillRect(0, 0, w, h);
        const cx = w / 2, faixa = w * 0.42; // ±100 cents
        ctx.strokeStyle = css('--stage-line'); ctx.lineWidth = 1;
        for (const c of [-100, -50, 0, 50, 100]) { const x = cx + c / 100 * faixa; ctx.beginPath(); ctx.moveTo(x, h * 0.3); ctx.lineTo(x, h * 0.72); ctx.stroke(); }
        ctx.fillStyle = css('--stage-text'); ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('baixo', cx - faixa, h * 0.85); ctx.fillText('certo', cx, h * 0.85); ctx.fillText('alto', cx + faixa, h * 0.85);
        ctx.fillStyle = css('--ok'); ctx.globalAlpha = 0.18; ctx.fillRect(cx - 0.5 * faixa, h * 0.3, faixa, h * 0.42); ctx.globalAlpha = 1;
        if (alvo != null) { ctx.fillStyle = css('--stage-text'); ctx.font = 'bold 15px system-ui, sans-serif'; ctx.fillText('Alvo: ' + nomeMidi(alvo), cx, h * 0.2); }
        if (midiF != null && alvo != null) {
          // compara na oitava mais próxima: a voz pode cantar uma oitava acima ou abaixo
          let dif = ((midiF - alvo) % 12 + 18) % 12 - 6; const c = Math.max(-120, Math.min(120, dif * 100));
          const x = cx + c / 100 * faixa;
          ctx.fillStyle = Math.abs(c) <= 50 ? css('--ok') : css('--warn');
          ctx.beginPath(); ctx.arc(x, h * 0.51, Math.min(18, h * 0.12), 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = css('--stage-text'); ctx.font = '12px system-ui, sans-serif'; ctx.fillText(NOMES[Math.round(midiF) % 12] + (c > 0 ? ' +' : ' ') + Math.round(c) + ' c', x, h * 0.51 + 32);
        } else if (midiF != null) { ctx.fillStyle = css('--stage-text'); ctx.font = 'bold 15px system-ui, sans-serif'; ctx.fillText('Você: ' + nomeMidi(Math.round(midiF)), cx, h * 0.51); }
        if (est) { ctx.fillStyle = css('--stage-text'); ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(est, 10, 18); }
      };
      desenhar(null, null, 'Toque em Começar e permita o microfone.');
      if (b.como) {
        const card = document.createElement('div'); card.className = 'peca-box como-cantar';
        card.innerHTML = `<div class="peca-info"><span class="rotulo">O que é cantar no piano</span><p class="texto">${esc(b.como)}</p>
          ${blocoNarracao('ouvido-cantar-como', 'O que é cantar no piano, em áudio', b.comoNarracao || '')}
          <div class="linha-botoes"><a class="btn" href="#aula-3-1">Abrir a aula 3.1</a></div></div>`;
        const painel = $('#ouvido-painel'); painel.parentElement.insertBefore(card, painel);
      }
      const tocarAlvo = () => { if (!item) return; tocarSequencia(item.notas.map((m, i) => ({ m, t: i * 1.1, d: 1 })), 60, 0.7); };
      // segmentação: nota estável = 350 ms dentro de ±45 cents; nova nota quando muda ≥ 60 cents ou depois de silêncio
      const ouvirVoz = (midiF, rms) => {
        const agora = performance.now();
        const alvo = item ? item.notas[Math.min(notasCantadas.length, item.notas.length - 1)] : null;
        desenhar(midiF, alvo, estadoVoz === 'ouvindo' ? `Nota ${notasCantadas.length + 1} de ${item.notas.length} · cante e segure` : '');
        if (estadoVoz !== 'ouvindo') return;
        if (midiF == null) { if (!silencioDesde) silencioDesde = agora; if (atualNota && agora - silencioDesde > 250) atualNota = null; return; }
        silencioDesde = 0;
        if (!atualNota || Math.abs(cents(midiF, atualNota.ref)) > 80) { atualNota = { ref: midiF, desde: agora, soma: midiF, n: 1, fechada: false }; return; }
        atualNota.soma += midiF; atualNota.n++; atualNota.ref = atualNota.ref * 0.9 + midiF * 0.1;
        if (!atualNota.fechada && agora - atualNota.desde >= 350) {
          atualNota.fechada = true;
          notasCantadas.push(atualNota.soma / atualNota.n);
          if (notasCantadas.length >= item.notas.length) avaliar();
        }
      };
      const avaliar = () => {
        estadoVoz = 'avaliando';
        const alvos = item.notas; const cant = notasCantadas.slice(0, alvos.length);
        // intervalos e frases: compara o movimento entre notas (a oitava da voz não importa); nota só: compara a classe
        const difs = alvos.map((m, i) => (((cant[i] - m) % 12) + 18) % 12 - 6); // em semitons, na oitava mais próxima
        const certas = difs.map(d => Math.abs(d) <= 0.5);
        const ok = certas.every(Boolean);
        k++; if (ok) acertos++;
        placar.textContent = `${acertos} de ${k}`;
        const descr = alvos.map((m, i) => `${NOMES[m % 12]}${certas[i] ? ' ✓' : ` (${difs[i] > 0 ? 'alto' : 'baixo'} ${Math.round(Math.abs(difs[i]) * 100)} c)`}`).join(' · ');
        dizer(ok ? `<b>Afinou.</b> ${descr}` : `<b>Quase.</b> ${descr}. Ouça de novo e cante mais ${difs.find(d => Math.abs(d) > 0.5) > 0 ? 'baixo' : 'alto'}.`, ok ? 'ok' : 'erro');
        if (ok) falar(['bem']);
        botoes([['proxima', ok ? 'Próxima →' : 'Tentar de novo', true], ['ouvir', '▶ Ouvir o alvo'], ['pular', 'Pular'], ['parar', 'Parar']]);
        if (ok) setTimeout(() => { if (!destruido && estadoVoz === 'avaliando') nova(); }, 2200);
      };
      const nova = () => {
        if (destruido) return;
        if (k >= TOTAL) return terminar();
        const n = nivel <= 1 ? 1 : nivel === 2 ? (k < 4 ? 1 : 2) : (k < 2 ? 1 : k < 5 ? 2 : 3);
        let notas;
        if (n === 1) notas = [55 + Math.floor(Math.random() * 13)];
        else if (n === 2) { const r = 55 + Math.floor(Math.random() * 10); const iv = sorteio(Ouvido.intervalosDoNivel(nivel).filter(x => x <= 7)); notas = [r, Math.random() < 0.5 || nivel < 4 ? r + iv : r - iv]; }
        else { const f = fraseDitado(Math.min(nivel, 3)); notas = f.notas.slice(0, 3 + Math.floor(Math.random() * 2)).map(x => x.m - 12); }
        item = { notas }; notasCantadas = []; atualNota = null; estadoVoz = 'ouvindo';
        rot.textContent = `${k + 1} de ${TOTAL} · ${n === 1 ? 'uma nota' : n === 2 ? 'dois sons' : 'frase de ' + notas.length + ' notas'}`;
        dizer(`Ouça${n === 1 ? ' a nota' : n === 2 ? ' os dois sons' : ' a frase'} e cante${n > 1 ? ', uma nota depois da outra, segurando cada uma' : ' em qualquer oitava, segurando até ficar verde'}.`);
        botoes([['ouvir', '▶ Ouvir de novo'], ['pular', 'Pular'], ['parar', 'Parar']]);
        tocarAlvo();
      };
      const terminar = () => {
        estadoVoz = 'parado'; Voz.parar();
        Ouvido.registrar('cantar', { acertos, total: Math.max(k, 1) });
        rot.textContent = 'Bloco concluído'; desenhar(null, null, '');
        dizer(`<b>${acertos} de ${k}</b> afinadas${k && acertos / k >= 0.75 ? ': a frase já está na voz' : '. Voz não se força: amanhã de novo, mais baixinho'}.`, 'ok');
        if (opts.aoFim) opts.aoFim();
        botoes(embutido ? [['denovo', 'Fazer de novo']] : [['voltar', 'Voltar ao treino de ouvido', true], ['denovo', 'Fazer de novo']]);
      };
      const comecar = async () => {
        dizer('Pedindo o microfone…');
        const ok = await Voz.iniciar(ouvirVoz);
        if (!ok) { dizer('<b>Sem microfone.</b> O navegador não liberou o áudio de entrada. No iPad, abra o curso no Safari para este bloco; no app MIDIWeb o microfone pode não estar disponível.', 'erro'); botoes([['comecar', 'Tentar de novo', true], ['voltar', 'Voltar']]); return; }
        k = 0; acertos = 0; nova();
      };
      bot.addEventListener('click', e => {
        const b = e.target.closest('[data-ouv]'); if (!b) return; const q = b.dataset.ouv;
        if (q === 'comecar') comecar();
        if (q === 'ouvir') tocarAlvo();
        if (q === 'proxima') { if (msg.dataset.tipo === 'ok') nova(); else { k = Math.max(0, k - 1); notasCantadas = []; atualNota = null; estadoVoz = 'ouvindo'; dizer('Mais uma vez: ouça e cante, segurando cada nota.'); tocarAlvo(); botoes([['ouvir', '▶ Ouvir de novo'], ['pular', 'Pular'], ['parar', 'Parar']]); } }
        if (q === 'pular') { k++; nova(); }
        if (q === 'parar') terminar();
        if (q === 'voltar') location.hash = 'ouvido';
        if (q === 'denovo') comecar();
      });
      obs.disconnect(); new MutationObserver(() => { if (!document.body.contains(cv)) { destruido = true; Voz.parar(); } }).observe(opts.vista || $('#vista-ouvido'), { childList: true });
      botoes([['comecar', '▶ Começar (microfone)', true]]);
      return;
    }
  }

  /* ------------------------------------------------------------ início */
  window.__curso = { avaliar, Midi, Nuvem, estado, lerMidi, planoMusica, configPadrao, concluirPedidos, aulaDaEtapa, abrirPeca, statusAula, Guia, Jornada, provaDe, provaPassada, marcarItemProva, Ouvido, Som, Voz, get player() { return playerAtual; } };
  if ('speechSynthesis' in window) { try { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => {}; } catch (e) { /* nada */ } }
  if ('serviceWorker' in navigator && location.protocol === 'https:') { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* nada */ } }
  const sair = $('#guiado-sair'); if (sair) sair.addEventListener('click', () => { Fluxo.parar(); if (playerAtual && playerAtual.tocando) playerAtual.parar(); rolar($('.topo'), 'start'); });
  Midi.iniciar(false);
  Nuvem.iniciar();
  rota();
  AtivarSom.conferir();
  document.addEventListener('piano-carregado', () => document.querySelectorAll('.som-estado').forEach(e => { e.textContent = 'Som: ' + Som.descricao; }));
  setTimeout(() => Som.prebuscar(), 800);
})();

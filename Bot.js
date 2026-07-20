// ==UserScript==
// @name         Bot Descarga XML DIAN - Documentos Recibidos
// @namespace    dlb.dian.bot
// @version      1.0
// @description  Descarga masiva de XML/ZIP de documentos recibidos en el portal DIAN, recargando entre cada descarga para refrescar el captcha de Turnstile.
// @match        https://catalogo-vpfe.dian.gov.co/Document/Received*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // Evita doble arranque si el script se inyecta dos veces en la misma carga
    if (window.__dianBotStarted) return;
    window.__dianBotStarted = true;

    // ===================== CONFIGURACIÓN =====================
    const KEY = 'dianBotState';      // clave de estado en localStorage
    const DOWNLOAD_DELAY = 4000;     // ms entre iniciar la descarga y recargar (sube si se cortan descargas)
    const TOKEN_TIMEOUT = 30000;     // ms máximo esperando que Turnstile genere el captcha
    const PAGE_LEN = 50;             // registros por página (50 encaja con los bloques de 150 de la DIAN)
    // ========================================================

    const $ = window.jQuery;

    // ---------- Estado persistente ----------
    function load() {
        try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; }
    }
    function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

    let state = load();
    if (!state || typeof state.running === 'undefined') {
        state = { running: false, done: false, page: 0, downloaded: {}, ok: 0 };
    }

    // ---------- Utilidades ----------
    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    function waitFor(cond, timeout = 15000, interval = 250) {
        return new Promise(resolve => {
            const t0 = Date.now();
            (function check() {
                let ok = false;
                try { ok = !!cond(); } catch (e) { ok = false; }
                if (ok) return resolve(true);
                if (Date.now() - t0 >= timeout) return resolve(false);
                setTimeout(check, interval);
            })();
        });
    }

    function dtReady() {
        return $ && $.fn && $.fn.dataTable && $.fn.dataTable.isDataTable('#tableDocuments');
    }
    function getDT() { return $('#tableDocuments').DataTable(); }

    // Ejecuta una acción sobre el DataTable y espera a que termine de redibujar (AJAX)
    function dtDraw(actionFn) {
        return new Promise(resolve => {
            const dt = getDT();
            let done = false;
            const finish = () => { if (done) return; done = true; setTimeout(resolve, 350); };
            dt.one('draw', finish);
            try { actionFn(dt); } catch (e) { console.warn('dtDraw', e); finish(); }
            setTimeout(finish, 8000); // por si no dispara 'draw'
        });
    }

    function collectRows() {
        const trs = Array.from(document.querySelectorAll('#tableDocuments tbody tr.document-row'));
        return trs.map(tr => {
            const btn = tr.querySelector('td.no-navigate button');
            const cufe = tr.getAttribute('data-id');
            const disabled = !btn || btn.classList.contains('disabled');
            return { tr, btn, cufe, disabled };
        }).filter(r => r.cufe);
    }

    function getToken() {
        const el = document.querySelector('input[name="cf-turnstile-response"]');
        return (el && el.value) ? el.value : '';
    }

    function hasNextPage(dt) {
        try { const i = dt.page.info(); return i.page < i.pages - 1; } catch (e) { return false; }
    }

    // ---------- Interfaz flotante ----------
    let statusDiv, btnStart, btnStop, btnReset, countDiv;

    function buildUI() {
        if (document.getElementById('dian-bot-panel')) return;
        const panel = document.createElement('div');
        panel.id = 'dian-bot-panel';
        panel.style.cssText = `
            position: fixed; bottom: 12px; left: 12px; width: 300px;
            background:#fff; border:2px solid #2563eb; border-radius:10px;
            padding:16px; box-shadow:0 10px 25px rgba(0,0,0,.25);
            z-index:2147483647; font-family:sans-serif; color:#222; font-size:13px;`;
        panel.innerHTML = `
            <div style="font-weight:bold;color:#2563eb;font-size:15px;margin-bottom:6px;">🤖 Bot XML DIAN — Recibidos</div>
            <div id="dian-bot-count" style="font-size:12px;color:#444;margin-bottom:8px;"></div>
            <div id="dian-bot-status" style="font-size:12px;font-weight:bold;min-height:32px;margin-bottom:10px;white-space:pre-line;"></div>
            <button id="dian-bot-start" style="width:100%;padding:9px;background:#16a34a;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:bold;margin-bottom:6px;">▶ Iniciar</button>
            <button id="dian-bot-stop"  style="width:100%;padding:9px;background:#dc2626;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:bold;margin-bottom:6px;">■ Detener</button>
            <button id="dian-bot-reset" style="width:100%;padding:7px;background:#6b7280;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:11px;">↺ Reiniciar progreso</button>`;
        document.body.appendChild(panel);

        statusDiv = panel.querySelector('#dian-bot-status');
        countDiv  = panel.querySelector('#dian-bot-count');
        btnStart  = panel.querySelector('#dian-bot-start');
        btnStop   = panel.querySelector('#dian-bot-stop');
        btnReset  = panel.querySelector('#dian-bot-reset');

        btnStart.addEventListener('click', onStart);
        btnStop.addEventListener('click', onStop);
        btnReset.addEventListener('click', onReset);

        renderButtons();
        renderCount();
    }

    function setStatus(msg) { if (statusDiv) statusDiv.textContent = msg; }
    function renderCount() {
        if (countDiv) countDiv.textContent =
            `Descargadas: ${state.ok}   |   Página actual: ${state.page + 1}`;
    }
    function renderButtons() {
        if (!btnStart) return;
        btnStart.style.display = state.running ? 'none' : 'block';
        btnStop.style.display  = state.running ? 'block' : 'none';
    }

    function onStart() {
        state = { running: true, done: false, page: 0, downloaded: {}, ok: 0 };
        save(); renderButtons(); renderCount();
        setStatus('Iniciando...');
        engine();
    }
    function onStop() {
        state.running = false; save(); renderButtons();
        setStatus('⏸️ Detenido por el usuario.');
    }
    function onReset() {
        localStorage.removeItem(KEY);
        state = { running: false, done: false, page: 0, downloaded: {}, ok: 0 };
        save(); renderButtons(); renderCount();
        setStatus('Progreso reiniciado. Listo para empezar de cero.');
    }

    // ---------- Motor principal ----------
    async function engine() {
        if (!state.running) return;

        setStatus('Preparando la tabla...');
        const ready = await waitFor(dtReady, 25000);
        if (!ready) { setStatus('No cargó la tabla. Reintentando...'); setTimeout(engine, 2500); return; }
        await waitFor(() => collectRows().length > 0, 20000);

        const dt = getDT();

        // Forzar 50 registros por página y posicionarse en la página objetivo
        try {
            if (dt.page.len() !== PAGE_LEN) await dtDraw(d => d.page.len(PAGE_LEN).draw());
            if (dt.page.info().page !== state.page) await dtDraw(d => d.page(state.page).draw('page'));
        } catch (e) { console.warn('paginación', e); }
        await sleep(400);
        renderCount();

        if (!state.running) return;

        const rows = collectRows();
        const target = rows.find(r => !r.disabled && !state.downloaded[r.cufe]);

        // Si ya no quedan filas pendientes en esta página
        if (!target) {
            if (hasNextPage(dt)) {
                state.page += 1; save(); renderCount();
                setStatus('✅ Página completa. Pasando a la página ' + (state.page + 1) + '...');
                await sleep(600);
                return engine();
            } else {
                state.running = false; state.done = true; save(); renderButtons();
                setStatus('🎉 ¡Terminado!\nTotal descargadas: ' + state.ok);
                return;
            }
        }

        // Esperar a que Turnstile tenga un captcha válido
        setStatus('Esperando captcha de seguridad...');
        const hasToken = await waitFor(() => getToken().length > 20, TOKEN_TIMEOUT);
        if (!state.running) return;
        if (!hasToken) {
            setStatus('⚠️ El captcha no se completó solo.\nQuizá pide resolverlo a mano. Bot detenido.');
            state.running = false; save(); renderButtons();
            return;
        }

        // Marcar ANTES de descargar (para no repetir si algo recarga inesperadamente)
        state.downloaded[target.cufe] = true;
        state.ok += 1;
        save(); renderCount();

        setStatus('⬇️ Descargando #' + state.ok + ' (pág ' + (state.page + 1) + ')\n' + target.cufe.slice(0, 12) + '...');
        target.btn.click(); // dispara el handler real de la DIAN (arma la URL con el token)

        // Esperar a que arranque la descarga y recargar para obtener un token nuevo
        await sleep(DOWNLOAD_DELAY);
        if (!state.running) return;
        setStatus('🔄 Recargando para el siguiente...');
        await sleep(300);
        location.reload();
    }

    // ---------- Arranque ----------
    function init() {
        buildUI();
        if (state.running) {
            setStatus('▶ Reanudando descarga automática...');
            engine();
        } else if (state.done) {
            setStatus('🎉 Última corrida finalizada.\nDescargadas: ' + state.ok + '\nPulsa Iniciar para una nueva.');
        } else {
            setStatus('Listo. Filtra el mes, espera a que cargue la tabla y pulsa ▶ Iniciar.');
        }
    }

    if (document.body) init();
    else window.addEventListener('DOMContentLoaded', init);
})();

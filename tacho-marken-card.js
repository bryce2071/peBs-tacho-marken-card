/*
 * Tacho mit Marken – Lovelace-Karte: Tacho wie die eingebaute Gauge-Karte (Bereiche, Zeiger),
 * zusätzlich Markierungsstriche für weitere Werte derselben Einheit, z. B. die PV-Prognose.
 * Beispiel: PV-Erzeugung heute mit der Tagesprognose (Strich) und dem aktuell erwarteten Wert (Dreieck).
 *
 * Konfiguration:
 *   type: custom:tacho-marken-card
 *   entity: sensor.pv_erzeugung_heute
 *   name: PV-Erzeugung heute
 *   min: 0
 *   max: 75
 *   needle: true                      # Zeiger (sonst gefüllter Bogen)
 *   segments:                         # wie bei der Gauge-Karte
 *     - {from: 0, color: "#ffcc80"}
 *   marken:                           # die erste Marke liegt oben
 *     - entity: sensor.pv_prognose_heute
 *       name: Prognose
 *       attribut_stand: stand         # optional: Attribut mit der Uhrzeit, erscheint als „(Stand 07:30)“
 *     - entity: sensor.pv_heute_erwartet
 *       name: Aktuell erwartet
 *       form: dreieck                 # Dreieck außen am Bogen statt Strich (bleibt auch dicht neben einem Strich erkennbar)
 *       farbe: "#2a78d6"              # optional, sonst Blau
 *   Striche können mit „gestrichelt: true“ gestrichelt werden.
 * Alle Einstellungen gehen auch im Bearbeiten-Dialog der Karte (seit 1.3.0).
 *
 * Quelle: https://github.com/bryce2071/peBs-ha-tacho-marken-card (MIT-Lizenz)
 */
const TMK_VERSION = "1.5.3";

const R = 40; // Radius der Bogenmitte
const B = 15; // Bogenbreite
const TEXT_MAX = 44; // größte Breite des Werts (Einheiten), damit er den Zeiger nicht berührt
const SCHRIFT_MAX = 12;

export function zahlWert(st) {
  const n = st ? parseFloat(st.state) : NaN;
  return Number.isFinite(n) ? n : null;
}

// Winkel 0 (min, links) … 180 (max, rechts)
export function winkel(wert, min, max) {
  if (!(max > min) || wert === null) return 0;
  return ((Math.min(Math.max(wert, min), max) - min) / (max - min)) * 180;
}

// Punkt auf dem Kreis um (0,0): Winkel 0 = links, 90 = oben, 180 = rechts (SVG-y nach unten)
export function punkt(r, w) {
  const rad = (w * Math.PI) / 180;
  return [-r * Math.cos(rad), -r * Math.sin(rad)];
}

export function bogen(r, w0, w1) {
  const [x0, y0] = punkt(r, w0);
  const [x1, y1] = punkt(r, w1);
  return `M ${x0.toFixed(3)} ${y0.toFixed(3)} A ${r} ${r} 0 0 1 ${x1.toFixed(3)} ${y1.toFixed(3)}`;
}

// ungefähre Textbreite in em (Roboto-ähnlich), für die Schriftgröße des Werts
export function breiteEm(s) {
  let w = 0;
  for (const ch of String(s)) {
    if (/[0-9]/.test(ch)) w += 0.56;
    else if (/[.,:;'!|il]/.test(ch)) w += 0.26;
    else if (/\s/.test(ch)) w += 0.25;
    else if (/[mwMW]/.test(ch)) w += 0.86;
    else if (/[A-Z]/.test(ch)) w += 0.66;
    else w += 0.55;
  }
  return w;
}

export function schriftGroesse(text) {
  return Math.min(SCHRIFT_MAX, TEXT_MAX / Math.max(breiteEm(text), 0.5));
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function zustandText(hass, st) {
  if (!st) return "–";
  if (["unknown", "unavailable"].includes(st.state)) return "–";
  if (hass && typeof hass.formatEntityState === "function") return hass.formatEntityState(st);
  const n = zahlWert(st);
  const e = (st.attributes && st.attributes.unit_of_measurement) || "";
  return n === null ? st.state : `${n.toLocaleString("de-DE", { maximumFractionDigits: 2 })}${e ? " " + e : ""}`;
}

// SVG des Tachos; die Marken ragen etwas über den Bogen hinaus
export function tachoSvg(m) {
  const segs = (m.segments || []).filter((s) => Number.isFinite(Number(s.from))).sort((a, b) => a.from - b.from);
  let html = `<path class="grund" d="${bogen(R, 0, 180)}"></path>`;
  if (m.needle) {
    for (const s of segs) {
      const w0 = winkel(Number(s.from), m.min, m.max);
      html += `<path class="stufe" style="stroke:${esc(s.color)}" d="${bogen(R, w0, 180)}"></path>`;
    }
  } else {
    const farbe = segs.filter((s) => m.wert !== null && m.wert >= s.from).map((s) => s.color).pop() || "var(--primary-color)";
    if (m.wert !== null && m.wert > m.min) html += `<path class="stufe" style="stroke:${esc(farbe)}" d="${bogen(R, 0, Math.max(winkel(m.wert, m.min, m.max), 0.5))}"></path>`;
  }
  // Marken: Striche quer über den Bogen (etwas über den Rand hinaus), Dreiecke außen am Bogen.
  // Erst alle Ränder, dann alle Striche, damit dicht beieinander liegende Striche sich nicht verdecken;
  // die erste Marke liegt oben.
  const sichtbar = m.marken.filter((mk) => mk.wert !== null).reverse();
  const linien = sichtbar.filter((mk) => mk.form !== "dreieck").map((mk) => {
    const w = winkel(mk.wert, m.min, m.max);
    const [xa, ya] = punkt(R - B / 2 - 2, w);
    const [xb, yb] = punkt(R + B / 2 + 3, w);
    return { mk, a: `x1="${xa.toFixed(2)}" y1="${ya.toFixed(2)}" x2="${xb.toFixed(2)}" y2="${yb.toFixed(2)}"` };
  });
  const dreiecke = sichtbar.filter((mk) => mk.form === "dreieck");
  if (sichtbar.length) {
    html += `<g class="marken">`;
    html += linien.map((l) => `<line class="halo" ${l.a}></line>`).join("");
    html += linien.map((l) => `<line class="strich${l.mk.gestrichelt ? " gestrichelt" : ""}" style="stroke:${esc(l.mk.farbe)}" ${l.a}><title>${esc(l.mk.titel)}</title></line>`).join("");
    html += dreiecke
      .map((mk) => `<path class="dreieck" style="fill:${esc(mk.farbe)}" d="M ${-(R + B / 2 + 1.2)} 0 L -54.9 -2.1 L -54.9 2.1 z" transform="rotate(${winkel(mk.wert, m.min, m.max).toFixed(2)})"><title>${esc(mk.titel)}</title></path>`)
      .join("");
    html += `</g>`;
  }
  if (m.needle && m.wert !== null) {
    html += `<path class="zeiger" d="M -25 -2.5 L -47.5 0 L -25 2.5 z" transform="rotate(${winkel(m.wert, m.min, m.max).toFixed(2)})"></path>`;
  }
  html += `<text class="wert" x="0" y="-0.8" font-size="${schriftGroesse(m.wertText).toFixed(2)}">${esc(m.wertText)}</text>`;
  return `<svg class="tacho" viewBox="-56 -56 112 58" role="img" aria-label="${esc(m.label)}">${html}</svg>`;
}

export function karteHtml(m) {
  const legende = m.marken.length
    ? `<div class="legende">${m.marken
        .map(
          (mk) =>
            `<span class="eintrag" title="${esc(mk.titel)}"><svg class="muster" viewBox="0 0 14 14" aria-hidden="true">${mk.form === "dreieck" ? `<path d="M 7 13 L 3 2.5 L 11 2.5 z" style="fill:${esc(mk.farbe)}"></path>` : `<line x1="7" y1="1" x2="7" y2="13" class="${mk.gestrichelt ? "gestrichelt" : ""}" style="stroke:${esc(mk.farbe)}"></line>`}</svg>${esc(mk.name)} <b>${esc(mk.text)}</b>${mk.stand ? ` <span class="stand">(Stand ${esc(mk.stand)})</span>` : ""}</span>`
        )
        .join("")}</div>`
    : "";
  return `<ha-card tabindex="0"><div class="innen">
  <div class="rahmen">${tachoSvg(m)}</div>
  <div class="name">${esc(m.name)}</div>
  ${legende}
</div></ha-card>`;
}

const CSS = `
:host { display: block; height: 100%; --tmk-blau: #2a78d6; }
:host(.dunkel) { --tmk-blau: #3987e5; }
ha-card { height: 100%; box-sizing: border-box; overflow: hidden; }
.innen { height: 100%; box-sizing: border-box; padding: 16px 16px 14px; display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; }
.rahmen { width: 100%; max-width: 400px; }
.tacho { display: block; width: 100%; overflow: visible; }
.grund { fill: none; stroke: var(--primary-background-color); stroke-width: ${B}; }
.stufe { fill: none; stroke-width: ${B}; }
.zeiger { fill: var(--primary-text-color); stroke: var(--card-background-color, var(--ha-card-background, #fff)); stroke-width: 1; stroke-linejoin: round; }
.marken line { stroke-linecap: round; }
.halo { stroke: var(--card-background-color, var(--ha-card-background, #fff)); stroke-width: 3.8; }
.dreieck { stroke: var(--card-background-color, var(--ha-card-background, #fff)); stroke-width: 1.2; stroke-linejoin: round; paint-order: stroke; }
.strich { stroke-width: 1.9; }
.strich.gestrichelt { stroke-width: 1.5; stroke-dasharray: 2.4 1.7; stroke-linecap: butt; }
.wert { fill: var(--primary-text-color); text-anchor: middle; direction: ltr; }
.name { margin-top: 10px; text-align: center; font-size: 15px; line-height: 1.3; color: var(--primary-text-color); }
.legende { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 16px; margin-top: 6px; font-size: 13px; line-height: 1.5; color: var(--secondary-text-color); }
.legende b { color: var(--primary-text-color); font-weight: 500; }
.eintrag { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.muster { width: 14px; height: 14px; flex: none; }
.muster line { stroke-width: 2.6; stroke-linecap: round; }
.muster line.gestrichelt { stroke-width: 2.2; stroke-dasharray: 3 2; stroke-linecap: butt; }
.stand { font-size: 12px; }
`;

if (typeof HTMLElement !== "undefined" && typeof customElements !== "undefined" && !customElements.get("tacho-marken-card")) {
  // ------------------------------------------------------------------ Position halten (gleich in allen peBs-Karten)
  // Was man antippt, bleibt beim Neuzeichnen der Karte genau an seiner Stelle auf dem Bildschirm – auch wenn sie kurz
  // nachlädt (solange hält die Karte ihre Höhe). Verschwindet es (z. B. ein erledigter Eintrag), rückt das Nächste an
  // seine Stelle. Zeichnet die Karte ohne Tippen neu (neue Daten), bleibt stehen, was oben im Bild ist. Rollt man selbst
  // (Wischen, Mausrad, Tasten), tippt man außerhalb der Karte oder ändert sich die Größe des Bildes (Tastatur auf dem
  // Handy), hält der Baustein nichts mehr fest; Elemente in einem Fenster über der Seite hält er nie. Von selbst rollt
  // eine Karte nie mehr ganz nach oben: PebsPosition.zeigen(el) bringt Aufgeklapptes nur so weit ins Bild, dass sein
  // Anfang zu sehen ist ({ ganz: true }: das ganze Element, wenn es passt); nur Sprünge aus einer anderen Karte dürfen
  // mit { oben: true } an den oberen Rand. Erkannt werden Elemente am Merkmal (data-…, id, name, for, href; sonst Tag und
  // Klassen) und ihrer Nummer darunter – so übersteht der Halt das Neuzeichnen (innerHTML).
  // „Weitere zeigen“ (Attribut data-pebs-weiter am Knopf, bei Umschaltern nur im zugeklappten Zustand): gehalten wird,
  // was über dem Knopf steht, nicht der Knopf oder das Nächste – neue Zeilen wachsen nach unten, die Ansicht bleibt stehen.
  // Einbinden: PebsPosition.anbinden(this.shadowRoot) direkt nach attachShadow; mehrfaches Anbinden schadet nicht.
  class PebsPosition {
    static anbinden(wurzel) {
      if (!wurzel || typeof MutationObserver === "undefined" || typeof wurzel.addEventListener !== "function") return null;
      let p = PebsPosition.gebunden.get(wurzel);
      if (!p) {
        try {
          p = new PebsPosition(wurzel);
        } catch (_e) {
          return null; // Tests ohne echtes DOM: ohne Halt
        }
        PebsPosition.gebunden.set(wurzel, p);
      }
      return p;
    }

    // Element ins Bild bringen, ohne zu springen: nur wenn sein Anfang nicht zu sehen ist, und nur so weit wie nötig.
    static zeigen(el, { oben = false, ganz = false, glatt = true } = {}) {
      if (!el?.isConnected || typeof el.getBoundingClientRect !== "function") return;
      for (const w of [el.shadowRoot, el.getRootNode?.()]) {
        const p = w && PebsPosition.gebunden.get(w);
        if (!p) continue;
        p.loslassen(); // die Karte will selbst dorthin – nichts mehr festhalten …
        p.frei = Date.now() + 1200; // … auch nicht beim gleich folgenden Neuzeichnen
      }
      const r = el.getBoundingClientRect();
      if (!r.height && !r.width) return;
      const kopf = PebsPosition.kopf(el);
      const hoehe = window.innerHeight || document.documentElement.clientHeight || 0;
      let dy = 0;
      if (oben || r.top < kopf) dy = r.top - kopf - 8;
      else {
        // so viel vom Anfang soll zu sehen sein: ein Drittel des Bildes – mit ganz das ganze Element, wenn es passt
        const passt = ganz && r.height <= hoehe - kopf - 16;
        const anfang = passt ? r.height : Math.min(r.height, Math.max(80, (hoehe - kopf) * 0.33));
        if (r.top + anfang > hoehe) dy = Math.min(r.top + anfang - hoehe + 8, r.top - kopf - 8);
      }
      if (Math.abs(dy) >= 1) PebsPosition.rollen(el, dy, glatt);
    }

    // Unterkante der Kopfleiste von Home Assistant (Titel und Tabs) – darunter beginnt das Sichtbare
    static kopf(start) {
      let n = start;
      for (let i = 0; i < 40 && n; i += 1) {
        const host = n.getRootNode?.()?.host;
        if (!host) break;
        if (host.localName === "hui-root") {
          const r = host.shadowRoot?.querySelector(".header")?.getBoundingClientRect();
          if (r) return r.height > 0 ? Math.max(0, r.bottom) : 0;
          break;
        }
        n = host;
      }
      try {
        const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height"));
        return Number.isFinite(h) && h > 0 ? h : 56;
      } catch (_e) {
        return 56;
      }
    }

    // Der Bereich, in dem die Karte rollt (in Home Assistant meist die ganze Seite)
    static rollbar(start) {
      for (let n = start; n;) {
        n = n.assignedSlot || n.parentElement || n.parentNode?.host || null;
        if (!n || n === document.body || n === document.documentElement) break;
        let oy = "";
        try {
          oy = getComputedStyle(n).overflowY;
        } catch (_e) {
          oy = "";
        }
        if (["auto", "scroll", "overlay"].includes(oy) && n.scrollHeight > n.clientHeight + 1) return n;
      }
      return document.scrollingElement || document.documentElement;
    }

    // Rollen; gibt den Bereich zurück und wie weit er sich (sofort) bewegt hat
    static rollen(start, dy, glatt = false) {
      const s = PebsPosition.rollbar(start);
      const vorher = s.scrollTop;
      let ruhig = false;
      try {
        ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch (_e) {
        ruhig = false;
      }
      try {
        s.scrollBy({ top: dy, behavior: glatt && !ruhig ? "smooth" : "instant" });
      } catch (_e) {
        s.scrollTop += dy;
      }
      return { s, bewegt: s.scrollTop - vorher };
    }

    // Merkmal eines Elements, das das Neuzeichnen übersteht (leer: keins)
    static merkmal(el) {
      if (!el || el.nodeType !== 1 || !el.attributes) return "";
      const teile = [];
      for (const a of el.attributes) {
        const stark = (a.name.startsWith("data-") && !a.name.startsWith("data-pebs")) ||
          ["id", "name", "for", "href"].includes(a.name);
        if (stark && a.value.length <= 300) teile.push(`[${a.name}="${window.CSS.escape(a.value)}"]`);
      }
      if (teile.length) return el.localName + teile.join("");
      const klassen = [...(el.classList || [])].filter((k) => !/^(auf|zu|offen|aktiv|an|aus|busy|laeuft|neu|gewaehlt|markiert)$/.test(k));
      return klassen.length ? el.localName + klassen.map((k) => `.${window.CSS.escape(k)}`).join("") : "";
    }

    static global() {
      if (PebsPosition.angemeldet) return;
      PebsPosition.angemeldet = true;
      const nutzer = () => {
        const t = Date.now();
        for (const p of PebsPosition.alle) {
          if (!p.wurzel.host?.isConnected) PebsPosition.alle.delete(p); // kommt beim nächsten Tippen wieder dazu
          p.bewegt = t;
          p.loslassen();
        }
      };
      let startY = null;
      window.addEventListener("wheel", nutzer, { passive: true, capture: true });
      window.addEventListener("touchstart", (ev) => { startY = ev.touches?.[0]?.clientY ?? null; }, { passive: true, capture: true });
      window.addEventListener("touchmove", (ev) => {
        const y = ev.touches?.[0]?.clientY;
        if (startY === null || y === undefined || Math.abs(y - startY) > 10) nutzer(); // kleines Zittern beim Tippen zählt nicht
      }, { passive: true, capture: true });
      window.addEventListener("keydown", (ev) => {
        const t = ev.composedPath?.()[0];
        if (t && (t.isContentEditable || ["input", "textarea", "select"].includes(t.localName))) return;
        if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", " "].includes(ev.key)) nutzer();
      }, true);
      // Ein Tipp außerhalb einer Karte (auch auf die Bildlaufleiste) beendet ihren Halt
      window.addEventListener("pointerdown", (ev) => {
        const pfad = ev.composedPath?.() || [];
        for (const p of PebsPosition.alle) if (!pfad.includes(p.wurzel)) p.loslassen();
      }, { passive: true, capture: true });
      // Tastatur auf dem Handy, Drehen, anderes Fenster: das Bild ändert sich – der Browser rollt dann selbst
      window.addEventListener("resize", nutzer, { passive: true });
      window.visualViewport?.addEventListener("resize", nutzer, { passive: true });
    }

    constructor(wurzel) {
      this.wurzel = wurzel;
      this.halt = null; // nach dem Tippen: { kette, seit, ende, max, hoehe }
      this.oben = null; // ohne Tippen: was oben im Bild ist
      this.bewegt = 0;
      this.gerollt = 0;
      this.min = null;
      this.box = null;
      this.uhr = null;
      this.bild = 0;
      this.frei = 0; // bis dahin hält der Baustein nichts fest (die Karte rollt selbst, zeigen)
      const merken = (ev) => this.tippen(ev);
      wurzel.addEventListener("pointerdown", merken, true);
      wurzel.addEventListener("click", merken, true);
      wurzel.addEventListener("change", merken, true);
      wurzel.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") merken(ev); }, true);
      PebsPosition.global();
      this.zeichnenAbfangen();
      this.beob = new MutationObserver(() => this.neu());
      this.beob.observe(wurzel, { childList: true, subtree: true });
    }

    // Zeichnet die Karte alles neu (wurzel.innerHTML = …), ist die neue ha-card einen Moment lang leer. Der Browser
    // rollte dann ganz nach oben. Deshalb vorher die Höhe festhalten; neu() gibt sie wieder frei.
    zeichnenAbfangen() {
      const art = typeof ShadowRoot === "undefined" ? null : Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "innerHTML")
        || Object.getOwnPropertyDescriptor(window.Element?.prototype || {}, "innerHTML");
      if (!art?.set || !(this.wurzel instanceof ShadowRoot)) return;
      const p = this;
      Object.defineProperty(this.wurzel, "innerHTML", {
        configurable: true,
        get() { return art.get.call(this); },
        set(html) {
          const host = this.host;
          if (!p.min && host?.isConnected && host.style) {
            const h = host.getBoundingClientRect().height;
            if (h && PebsPosition.rollbar(host).scrollTop >= 1) {
              p.min = { alt: host.style.minHeight };
              host.style.minHeight = `${Math.round(h)}px`;
            }
          }
          art.set.call(this, html);
        },
      });
    }

    // Die neue ha-card, solange sie ihren Inhalt noch nicht zeigt (Lit zeichnet erst im nächsten Schritt)
    unfertig() {
      const k = this.wurzel.querySelector("ha-card");
      return k?.shadowRoot && !k.shadowRoot.querySelector("slot") ? k : null;
    }

    tippen(ev) {
      const jetzt = Date.now();
      if (ev.type !== "pointerdown" && this.halt && jetzt - this.halt.seit < 800) return; // schon gemerkt
      const host = this.wurzel.host;
      if (!host?.isConnected) return;
      const pfad = ev.composedPath?.() || [];
      const ziel = pfad.find((n) => n?.nodeType === 1 && n.getRootNode?.() === this.wurzel);
      const kette = [];
      for (let el = ziel; el && kette.length < 8; el = el.parentElement) {
        const k = this.eintrag(el);
        if (k) kette.push(k);
      }
      // Eindeutige Merkmale (data-…, id) zuerst: Klassen allein treffen nach dem Aufklappen leicht die nächste Zeile
      kette.sort((a, b) => b.sel.includes("[") - a.sel.includes("["));
      const oben = this.obenFinden();
      if (oben) kette.push(oben); // zur Not: was oben im Bild ist
      const weiter = pfad.find((n) => n?.nodeType === 1 && n.hasAttribute?.("data-pebs-weiter"));
      const fest = weiter ? this.darueber(weiter) : null;
      if (fest) kette.splice(0, kette.length, fest);
      if (!kette.length) return;
      PebsPosition.alle.add(this);
      this.anschliessen();
      this.mindestEnde();
      this.halt = { kette, seit: jetzt, ende: jetzt + PebsPosition.FENSTER, max: jetzt + PebsPosition.MAX,
        hoehe: host.getBoundingClientRect().height || 0 };
      this.wecker();
    }

    // Was über einem Knopf „Weitere zeigen“ steht (am Knopf hochsteigen, bis davor etwas mit Merkmal kommt)
    darueber(knopf) {
      for (let n = knopf; n && n.getRootNode?.() === this.wurzel; n = n.parentElement) {
        const oben = n.getBoundingClientRect().top;
        for (let v = n.previousElementSibling; v; v = v.previousElementSibling) {
          const k = v.getBoundingClientRect().bottom <= oben + 1 ? this.eintrag(v) : null;
          if (k) return { ...k, danach: null, davor: null };
        }
      }
      return null;
    }

    eintrag(el) {
      const sel = PebsPosition.merkmal(el);
      if (!sel) return null;
      const r = el.getBoundingClientRect();
      if (!r.height && !r.width) return null;
      return { sel, nr: this.nummer(el, sel), top: r.top, danach: this.nachbar(el, "nextElementSibling"),
        davor: this.nachbar(el, "previousElementSibling") };
    }

    nachbar(el, richtung) {
      let n = el[richtung];
      for (let i = 0; n && i < 6; i += 1, n = n[richtung]) {
        const sel = PebsPosition.merkmal(n);
        const r = n.getBoundingClientRect();
        if (sel && (r.height || r.width)) return { sel, nr: this.nummer(n, sel), top: r.top };
      }
      return null;
    }

    nummer(el, sel) {
      try {
        return Math.max(0, [...this.wurzel.querySelectorAll(sel)].indexOf(el));
      } catch (_e) {
        return 0;
      }
    }

    finden(sel, nr) {
      try {
        return this.wurzel.querySelectorAll(sel)[nr] || null;
      } catch (_e) {
        return null;
      }
    }

    // Nach dem Neuzeichnen (MutationObserver – noch vor dem nächsten Bild)
    neu(versuch = 0) {
      const jetzt = Date.now();
      if (this.halt && jetzt > this.halt.ende) this.loslassen(false);
      const host = this.wurzel.host;
      if (!host?.isConnected) {
        this.mindestEnde();
        return;
      }
      const karte = versuch < 5 ? this.unfertig() : null;
      if (karte) { // erst messen, wenn die ha-card fertig ist – noch vor dem nächsten Bild, notfalls im nächsten
        const weiter = () => this.neu(versuch + 1);
        if (versuch < 4) Promise.resolve(karte.updateComplete).then(weiter, weiter);
        else requestAnimationFrame(weiter);
        return;
      }
      PebsPosition.alle.add(this);
      this.anschliessen(); // ab jetzt merkt sich der Baustein beim Rollen, was oben im Bild ist
      if (jetzt < this.frei) {
        // die Karte rollt gerade selbst (zeigen) – nichts festhalten
      } else if (this.halt) {
        this.halt.ende = Math.min(this.halt.max, Math.max(this.halt.ende, jetzt + PebsPosition.NACHLAUF));
        this.mindestHalten(); // erst die Höhe halten, dann messen – sonst rollt der Browser schon nach oben
        if (this.halten(this.halt.kette, true)) this.mindestEnde();
        this.wecker();
      } else if (this.oben && jetzt - this.bewegt > 400 && jetzt - this.gerollt > 200) {
        this.halten([this.oben], false); // nicht, während die Seite noch rollt (Schwung nach dem Wischen)
      }
      if (!this.halt) this.mindestEnde();
      this.oben = this.obenFinden();
    }

    halten(kette, tipp) {
      for (const k of kette) {
        let el = this.finden(k.sel, k.nr);
        let soll = k.top;
        if (!el && k.danach) el = this.finden(k.danach.sel, k.danach.nr); // das Nächste rückt an die Stelle
        if (!el && k.davor) {
          el = this.finden(k.davor.sel, k.davor.nr);
          soll = k.davor.top;
        }
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (!r.height && !r.width) continue;
        const dy = r.top - soll;
        if (Math.abs(dy) < 1) return true;
        const { s, bewegt } = PebsPosition.rollen(this.wurzel.host, dy, false);
        if (Math.abs(bewegt) >= 1 && Math.abs(el.getBoundingClientRect().top - r.top) < 0.5) {
          // bleibt beim Rollen stehen (z. B. in einem Fenster über der Seite): zurück, das Nächste versuchen
          try {
            s.scrollBy({ top: -bewegt, behavior: "instant" });
          } catch (_e) {
            s.scrollTop -= bewegt;
          }
          continue;
        }
        return true;
      }
      return !tipp;
    }

    // Was oben im Bild ist (nur wenn die Karte oben aus dem Bild ragt)
    obenFinden() {
      const host = this.wurzel.host;
      if (!host?.isConnected || typeof this.wurzel.elementFromPoint !== "function") return null;
      const kopf = PebsPosition.kopf(host);
      const h = host.getBoundingClientRect();
      if (h.top >= kopf || h.bottom <= kopf + 20) return null;
      const x = Math.min(Math.max(h.left + h.width / 2, 1), (window.innerWidth || 1) - 1);
      let el = this.wurzel.elementFromPoint(x, kopf + 12);
      for (; el && el.getRootNode?.() === this.wurzel; el = el.parentElement) {
        const k = this.eintrag(el);
        if (k) return k;
      }
      return null;
    }

    anschliessen() {
      const s = PebsPosition.rollbar(this.wurzel.host);
      if (s === this.box) return;
      const auf = s === document.scrollingElement || s === document.documentElement ? window : s;
      if (this.box) (this.box === document.scrollingElement || this.box === document.documentElement ? window : this.box)
        .removeEventListener("scroll", this.beimRollen);
      this.beimRollen = this.beimRollen || (() => {
        this.gerollt = Date.now();
        if (this.bild) return;
        this.bild = requestAnimationFrame(() => {
          this.bild = 0;
          if (!this.halt) this.oben = this.obenFinden();
        });
      });
      auf.addEventListener("scroll", this.beimRollen, { passive: true });
      this.box = s;
    }

    mindestHalten() {
      const host = this.wurzel.host;
      if (this.min || !host?.style || !this.halt?.hoehe) return;
      this.min = { alt: host.style.minHeight };
      host.style.minHeight = `${Math.round(this.halt.hoehe)}px`;
    }

    mindestEnde() {
      const host = this.wurzel.host;
      if (!this.min) return;
      if (host?.style) host.style.minHeight = this.min.alt;
      this.min = null;
    }

    wecker() {
      clearTimeout(this.uhr);
      const h = this.halt;
      if (!h) return;
      this.uhr = setTimeout(() => {
        if (this.halt === h && Date.now() >= h.ende) this.loslassen();
        else if (this.halt === h) this.wecker();
      }, Math.max(50, h.ende - Date.now() + 20));
    }

    loslassen(freigeben = true) {
      this.halt = null;
      clearTimeout(this.uhr);
      if (freigeben) this.mindestEnde();
    }
  }
  PebsPosition.gebunden = new WeakMap();
  PebsPosition.alle = new Set();
  PebsPosition.angemeldet = false;
  PebsPosition.FENSTER = 2500; // so lange nach dem Tippen hält der Baustein fest …
  PebsPosition.NACHLAUF = 1500; // … und nach jedem Neuzeichnen noch so lange (die Antwort des Diensts kommt später) …
  PebsPosition.MAX = 10000; // … höchstens aber so lange

  // ------------------------------------------------------------------ Markieren und kopieren (gleich in allen peBs-Karten)
  // Home Assistant sperrt im Dashboard das Markieren (hui-root: user-select:none). Der Baustein macht Texte und Zahlen der
  // Karte wieder markierbar (am Handy lange drücken, am Rechner ziehen oder doppelklicken); Knöpfe, Reiter und Schalter
  // bleiben ausgenommen. Solange etwas markiert oder ein Zettel offen ist, hält halten() das Neuzeichnen an und holt es
  // danach nach. Der Klick am Ende einer Markierung löst nichts aus. In Diagrammen öffnet ein Tipp auf einen Teil mit
  // data-tip (HTML) oder SVG-<title> einen Zettel mit den Werten: Er bleibt stehen, bis woanders getippt wird, lässt sich
  // markieren und kopiert mit „Kopieren“ alles. zeigen(html|{text}, ereignis, element[, behaelter]) öffnet ihn auch für eigene Tooltips.
  // Optionen: nurIn = nur diese Teile markierbar, tips = eigene Tooltips der Karte (bei offenem Zettel ausgeblendet),
  // aktionen = weitere Teile, die selbst etwas tun (dort kein Zettel), titel = auch der Hinweistext (title) von HTML-Teilen.
  class PebsMarkieren {
    constructor(wurzel, optionen = {}) {
      this.wurzel = wurzel;
      this.opt = optionen;
      this.wartet = new Map(); // aufgeschobenes Neuzeichnen, je Aufruf nur das letzte
      this.zettelEl = null;
      this.tippsBlatt = null;
      try {
        const blatt = new CSSStyleSheet();
        blatt.replaceSync(PebsMarkieren.stil(optionen));
        const neu = [blatt];
        if (optionen.tips) {
          this.tippsBlatt = new CSSStyleSheet();
          this.tippsBlatt.replaceSync(`${optionen.tips} { visibility:hidden !important; }`);
          this.tippsBlatt.disabled = true;
          neu.push(this.tippsBlatt);
        }
        wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), ...neu];
      } catch (e) {
        /* ältere Browser: ohne eigenen Stil */
      }
      if (!wurzel || typeof wurzel.addEventListener !== "function") return; // ohne echtes DOM (Tests)
      wurzel.addEventListener("pointerdown", (e) => this._runter(e), true);
      wurzel.addEventListener("click", (e) => this._klickVorher(e), true);
      wurzel.addEventListener("click", (e) => this._klickNachher(e));
      PebsMarkieren.global();
    }

    static stil(o) {
      return `${o.nurIn || ":host"} { -webkit-user-select:text; user-select:text; -webkit-touch-callout:default; }
      ${PebsMarkieren.NICHT_MARKIERBAR} { -webkit-user-select:none; user-select:none; }
      input, textarea, [contenteditable]:not([contenteditable="false"]) { -webkit-user-select:text; user-select:text; }
      .pebs-mk-zettel { position:absolute; z-index:30; box-sizing:border-box; min-width:130px; max-width:min(300px, calc(100% - 8px));
        padding:8px 10px 6px; border-radius:10px; border:1px solid var(--divider-color, #ddd); text-align:left; white-space:normal;
        background:var(--card-background-color, var(--ha-card-background, #fff)); color:var(--primary-text-color, #212121);
        box-shadow:0 4px 14px rgba(0,0,0,.22); font-size:.82rem; line-height:1.4; font-weight:normal; letter-spacing:normal;
        -webkit-user-select:text; user-select:text; pointer-events:auto; cursor:auto; }
      .pebs-mk-inhalt { overflow-wrap:anywhere; }
      .pebs-mk-inhalt.pebs-mk-text { white-space:pre-line; }
      .pebs-mk-leiste { display:flex; justify-content:flex-end; gap:6px; margin-top:6px; }
      .pebs-mk-zettel button { all:unset; display:inline-flex; align-items:center; box-sizing:border-box; padding:3px 10px; min-height:26px;
        border-radius:13px; border:1px solid var(--divider-color, #ddd); font:inherit; font-size:.78rem; line-height:1.2;
        color:var(--primary-color, #03a9f4); background:transparent; cursor:pointer; -webkit-user-select:none; user-select:none; }
      .pebs-mk-zettel button:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
      .pebs-mk-zettel button.pebs-mk-zu { color:var(--secondary-text-color, #727272); }`;
    }

    // Markierter Text in dieser Karte?
    markiert() {
      let s = null;
      try {
        s = this.wurzel.getSelection ? this.wurzel.getSelection() : document.getSelection();
      } catch (e) {
        s = null;
      }
      if (!s || s.isCollapsed || !s.rangeCount || !String(s).trim()) return false;
      const drin = (n) => !!n && (n === this.wurzel.host || this.wurzel.contains(n));
      if (drin(s.anchorNode) || drin(s.focusNode)) return true;
      try {
        const r = s.getComposedRanges ? s.getComposedRanges({ shadowRoots: [this.wurzel] })[0] : null;
        return !!r && (drin(r.startContainer) || drin(r.endContainer));
      } catch (e) {
        return false;
      }
    }

    belegt() {
      if (this.zettelEl && !this.zettelEl.isConnected) this.zettelZu(false);
      return !!this.zettelEl || this.markiert();
    }

    // Am Anfang des Neuzeichnens: if (this._mk.halten(() => this._render())) return; – später kommt jeder Aufruf einmal dran
    halten(weiter) {
      if (!this.belegt()) return false;
      const k = String(weiter);
      this.wartet.delete(k);
      this.wartet.set(k, weiter);
      PebsMarkieren.wartende.add(this);
      return true;
    }

    nachholen() {
      if (PebsMarkieren.unten || this.belegt()) return;
      PebsMarkieren.wartende.delete(this);
      const alle = [...this.wartet.values()];
      this.wartet.clear();
      alle.forEach((f) => {
        try {
          f();
        } catch (e) {
          console.error(e);
        }
      });
    }

    // Knopf antippen beendet die Markierung, damit er wirkt; in Text tippen erledigt der Browser selbst
    _runter(e) {
      if (e.button || !this.markiert()) return;
      let weg = !!this.opt.nurIn;
      for (const el of e.composedPath()) {
        if (el === this.wurzel) break;
        if (!el || el.nodeType !== 1) continue;
        if (el.matches(PebsMarkieren.STEUERUNG)) {
          weg = true;
          break;
        }
        const st = getComputedStyle(el);
        const us = st.userSelect || st.webkitUserSelect;
        if (us && us !== "auto") {
          weg = us === "none";
          break;
        }
      }
      if (weg) {
        try {
          document.getSelection().removeAllRanges();
        } catch (e2) {
          /* nichts */
        }
      }
    }

    // Ende einer Markierung (ziehen, doppelt oder dreifach klicken): nicht auf- und zuklappen oder auswählen
    _klickVorher(e) {
      if (e.button || !this.markiert()) return;
      let zusammenfassung = false;
      for (const el of e.composedPath()) {
        if (el === this.wurzel) break;
        if (!el || el.nodeType !== 1) continue;
        if (el.matches(PebsMarkieren.STEUERUNG)) return;
        if (el.localName === "summary") zusammenfassung = true;
      }
      e.stopImmediatePropagation();
      e.stopPropagation();
      if (zusammenfassung) e.preventDefault();
    }

    _klickNachher(e) {
      if (e.button || this.markiert()) return;
      let quelle = null;
      for (const el of e.composedPath()) {
        if (el === this.wurzel) break;
        if (!el || el.nodeType !== 1) continue;
        if (el.classList.contains("pebs-mk-zettel") || el.matches(PebsMarkieren.AKTION)) return;
        if (this.opt.aktionen && el.matches(this.opt.aktionen)) return;
        if (!quelle) quelle = PebsMarkieren.quelle(el, this.opt.titel);
      }
      if (!quelle) return;
      // erst nach den Klick-Handlern der Karte: zeichnet sie dabei neu, war es eine Aktion – dann kein Zettel
      const pfad = e.composedPath();
      const ort = { clientX: e.clientX, clientY: e.clientY, composedPath: () => pfad };
      setTimeout(() => {
        if (quelle.el.isConnected && !this.markiert()) {
          this.zeigen(quelle.html != null ? quelle.html : { text: quelle.text }, ort, quelle.el);
        }
      }, 0);
    }

    static quelle(el, mitTitel) {
      const tip = el.getAttribute("data-tip");
      if (tip && tip.trim()) return { el, html: tip };
      if (typeof SVGElement !== "undefined" && el instanceof SVGElement) {
        const t = [...el.children].find((k) => k.localName === "title");
        const text = t ? t.textContent.trim() : "";
        if (text) return { el, text };
      }
      const titel = mitTitel ? (el.getAttribute("title") || "").trim() : "";
      return titel ? { el, text: titel } : null;
    }

    // Zettel mit den Werten (html: Text mit HTML der Karte, sonst { text }); behaelter: wohin (auch die Wurzel selbst)
    zeigen(inhaltWert, ereignis, el, behaelter) {
      this.zettelZu(false);
      const pfad = ereignis && ereignis.composedPath ? ereignis.composedPath() : [];
      // Kind ohne eigenes Schatten-DOM (dort würde der Zettel nicht gezeigt), sonst die Wurzel selbst
      const ohne = (x) => x && x.nodeType === 1 && !x.shadowRoot && !/^(style|link|script|template)$/.test(x.localName);
      behaelter = behaelter
        || pfad.find((x) => x && x.localName === "ha-card" && this.wurzel.contains(x))
        || (el && el.closest && el.closest("ha-card"))
        || this.wurzel.querySelector("ha-card")
        || [...this.wurzel.children].find(ohne)
        || this.wurzel;
      const mass = behaelter.host || behaelter; // an der Wurzel selbst: an der Karte messen
      const z = document.createElement("div");
      z.className = "pebs-mk-zettel";
      z.setAttribute("role", "dialog");
      z.setAttribute("aria-label", "Werte");
      z.innerHTML = '<div class="pebs-mk-inhalt"></div><div class="pebs-mk-leiste">'
        + '<button type="button" class="pebs-mk-kopieren">Kopieren</button>'
        + '<button type="button" class="pebs-mk-zu" title="Schließen" aria-label="Schließen">✕</button></div>';
      const inhalt = z.firstElementChild;
      if (typeof inhaltWert === "string") inhalt.innerHTML = inhaltWert;
      else {
        inhalt.textContent = (inhaltWert && inhaltWert.text) || "";
        inhalt.classList.add("pebs-mk-text");
      }
      z.querySelector(".pebs-mk-kopieren").addEventListener("click", async (ev) => {
        ev.stopPropagation();
        const k = ev.currentTarget;
        const ok = await PebsMarkieren.kopieren(inhalt.innerText.trim());
        k.textContent = ok ? "✓ Kopiert" : "✗ Nicht kopiert";
        clearTimeout(k._uhr);
        k._uhr = setTimeout(() => { k.textContent = "Kopieren"; }, 1800);
      });
      z.querySelector(".pebs-mk-zu").addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.zettelZu();
      });
      if (getComputedStyle(mass).position === "static") mass.style.position = "relative";
      behaelter.appendChild(z);
      this.zettelEl = z;
      PebsMarkieren.offen.add(this);
      if (this.tippsBlatt) this.tippsBlatt.disabled = false;
      this._legen(z, mass, ereignis, el);
    }

    _legen(z, b, e, el) {
      const er = el && el.getBoundingClientRect ? el.getBoundingClientRect() : b.getBoundingClientRect();
      const x = e && e.clientX ? e.clientX : er.left + er.width / 2;
      const y = e && e.clientY ? e.clientY : er.top + er.height / 2;
      const br = b.getBoundingClientRect();
      const ox = br.left + b.clientLeft;
      const oy = br.top + b.clientTop;
      const zb = z.offsetWidth;
      const zh = z.offsetHeight;
      const bb = b.clientWidth;
      const bh = b.clientHeight;
      const links = Math.max(4, Math.min(x - ox - zb / 2, bb - zb - 4));
      let oben = y - oy + 16;
      if (oben + zh > bh - 4 && y - oy - zh - 16 >= 4) oben = y - oy - zh - 16;
      const st = getComputedStyle(b);
      const schneidet = st.overflowX !== "visible" || st.overflowY !== "visible";
      if (schneidet && (oben + zh > bh - 2 || oben < 2 || zb > bb - 8)) {
        // Karte zu klein und schneidet ab: über allem am Bildschirm festmachen
        z.style.position = "fixed";
        const fl = Math.max(4, Math.min(x - zb / 2, window.innerWidth - zb - 4));
        const fo = y + 16 + zh > window.innerHeight - 4 ? Math.max(4, y - zh - 16) : y + 16;
        z.style.left = `${fl}px`;
        z.style.top = `${fo}px`;
        const ist = z.getBoundingClientRect(); // ein Vorfahr mit transform verschiebt „fixed“ – ausgleichen
        z.style.left = `${2 * fl - ist.left}px`;
        z.style.top = `${2 * fo - ist.top}px`;
        return;
      }
      z.style.left = `${links}px`;
      z.style.top = `${oben}px`;
    }

    zettelZu(nachholen = true) {
      if (this.zettelEl) this.zettelEl.remove();
      this.zettelEl = null;
      PebsMarkieren.offen.delete(this);
      if (this.tippsBlatt) this.tippsBlatt.disabled = true;
      if (nachholen) PebsMarkieren.spaeter();
    }

    static async kopieren(text) {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch (e) {
        /* weiter mit dem alten Weg */
      }
      const feld = document.createElement("textarea");
      feld.value = text;
      feld.setAttribute("readonly", "");
      feld.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
      document.body.appendChild(feld);
      feld.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (e) {
        ok = false;
      }
      feld.remove();
      return ok;
    }

    static spaeter(ms = 150) {
      clearTimeout(PebsMarkieren.uhr);
      PebsMarkieren.uhr = setTimeout(() => [...PebsMarkieren.wartende].forEach((m) => m.nachholen()), ms);
    }

    static global() {
      if (PebsMarkieren.bereit || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
      PebsMarkieren.bereit = true;
      document.addEventListener("selectionchange", () => PebsMarkieren.spaeter());
      window.addEventListener("pointerdown", (e) => {
        PebsMarkieren.unten = true;
        const pfad = e.composedPath();
        [...PebsMarkieren.offen].forEach((m) => {
          if (!pfad.includes(m.zettelEl)) m.zettelZu();
        });
        // Tipp außerhalb einer wartenden Karte beendet deren Markierung – wo nichts markierbar ist, hebt der Browser
        // sie sonst nicht auf und die Karte bliebe angehalten
        if (!e.button) {
          [...PebsMarkieren.wartende].forEach((m) => {
            if (!pfad.includes(m.wurzel.host) && m.markiert()) {
              try {
                document.getSelection().removeAllRanges();
              } catch (e2) {
                /* nichts */
              }
            }
          });
        }
      }, true);
      const hoch = () => {
        PebsMarkieren.unten = false;
        PebsMarkieren.spaeter(300);
      };
      window.addEventListener("pointerup", hoch, true);
      window.addEventListener("pointercancel", hoch, true);
      window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") [...PebsMarkieren.offen].forEach((m) => m.zettelZu());
      }, true);
    }
  }
  PebsMarkieren.wartende = new Set();
  PebsMarkieren.offen = new Set();
  PebsMarkieren.unten = false;
  PebsMarkieren.LEER = { halten: () => false, zeigen() {}, zettelZu() {}, markiert: () => false };
  PebsMarkieren.STEUERUNG = "button, a[href], input, select, textarea, label, option, [role=tab], [role=link], [role=menuitem], "
    + "[role=option], [role=checkbox], [role=switch], [role=slider], [contenteditable]:not([contenteditable=false]), ha-icon-button, "
    + "ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-select, ha-textfield, ha-slider, ha-formfield";
  PebsMarkieren.AKTION = `${PebsMarkieren.STEUERUNG}, summary, [role=button], [data-aktion], [data-action], [data-a], [data-tab], [data-pick], [onclick]`;
  PebsMarkieren.NICHT_MARKIERBAR = "button, label, select, option, [role=tab], [role=switch], [role=checkbox], [draggable=true], "
    + "ha-icon, ha-svg-icon, ha-state-icon, ha-icon-button, ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-slider, ha-select";
  // ------------------------------------------------------------------ Ende „Markieren und kopieren“

  class TachoMarkenCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      PebsPosition.anbinden(this.shadowRoot);
      // Antippen öffnet die Details – kein Zettel; Wert und Beschriftung lassen sich markieren und kopieren
      this._mk = new PebsMarkieren(this.shadowRoot, { aktionen: "ha-card" });
      this.shadowRoot.addEventListener("click", () => this._mehrInfo());
      this.shadowRoot.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this._mehrInfo();
        }
      });
    }

    static getConfigElement() {
      return document.createElement("tacho-marken-card-editor");
    }

    static getStubConfig(hass) {
      const states = (hass && hass.states) || {};
      const id = Object.keys(states).find(
        (e) => e.startsWith("sensor.") && zahlWert(states[e]) !== null && states[e].attributes && states[e].attributes.unit_of_measurement
      );
      return { entity: id || "", min: 0, max: 100, needle: true, marken: [] };
    }

    setConfig(config) {
      if (!config || !config.entity) throw new Error("Bitte eine Entität angeben (entity: sensor.…)");
      const min = Number(config.min ?? 0);
      const max = Number(config.max ?? 100);
      if (!(max > min)) throw new Error("max muss größer als min sein");
      this._cfg = { ...config, min, max, needle: config.needle !== false, marken: Array.isArray(config.marken) ? config.marken : [] };
      this._alt = null;
      if (this._hass) this._render();
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._cfg) return;
      // nur neu zeichnen, wenn sich ein beteiligter Zustand oder das Farbschema geändert hat
      const objs = [this._cfg.entity, ...this._cfg.marken.map((m) => m.entity)].map((id) => hass.states[id]);
      objs.push(!!(hass.themes && hass.themes.darkMode));
      if (this._alt && this._alt.length === objs.length && this._alt.every((o, i) => o === objs[i])) return;
      this._alt = objs;
      this._render();
    }

    connectedCallback() {
      requestAnimationFrame(() => this._einpassen());
    }

    getCardSize() {
      return 5;
    }

    getGridOptions() {
      return { columns: 6, rows: "auto", min_columns: 4 };
    }

    _mehrInfo() {
      if (!this._cfg) return;
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: this._cfg.entity }, bubbles: true, composed: true }));
    }

    // Schätzung der Schriftgröße nachmessen (nur möglich, wenn die Karte sichtbar ist)
    _einpassen() {
      const t = this.shadowRoot.querySelector("text.wert");
      if (!t || !this.isConnected) return;
      let w = 0;
      try {
        w = t.getComputedTextLength();
      } catch (e) {
        return;
      }
      if (w > TEXT_MAX + 0.5) t.setAttribute("font-size", ((parseFloat(t.getAttribute("font-size")) * TEXT_MAX) / w).toFixed(2));
    }

    _render() {
      if (this._mk.halten(() => this._render())) return;
      const c = this._cfg;
      const h = this._hass;
      const st = h.states[c.entity];
      const wert = zahlWert(st);
      const marken = c.marken.map((mk) => {
        const ms = h.states[mk.entity];
        const v = zahlWert(ms);
        const stand = v !== null && mk.attribut_stand && ms && ms.attributes ? ms.attributes[mk.attribut_stand] || "" : "";
        const name = mk.name || (ms && ms.attributes && ms.attributes.friendly_name) || mk.entity;
        const text = zustandText(h, ms);
        return { wert: v, name, text, stand, form: mk.form === "dreieck" ? "dreieck" : "strich", gestrichelt: !!mk.gestrichelt, farbe: mk.farbe || "var(--tmk-blau)", titel: `${name}: ${text}${stand ? " (Stand " + stand + ")" : ""}` };
      });
      const name = c.name || (st && st.attributes && st.attributes.friendly_name) || c.entity;
      const wertText = zustandText(h, st);
      const m = {
        min: c.min,
        max: c.max,
        needle: c.needle,
        segments: c.segments,
        wert,
        wertText,
        name,
        marken,
        label: `${name}: ${wertText}` + marken.map((mk) => `, ${mk.name}: ${mk.text}`).join(""),
      };
      this.classList.toggle("dunkel", !!(h.themes && h.themes.darkMode));
      this.shadowRoot.innerHTML = `<style>${CSS}</style>${karteHtml(m)}`;
      this._einpassen();
    }
  }

  // ---------- Bearbeiten-Dialog ----------

  // HA lädt seine Formular-Bausteine (ha-form, Auswahlfelder) erst mit einem Editor –
  // notfalls einmal den Editor der Entitäten-Karte laden, dann sind sie da.
  let formVersprechen = null;
  const haFormLaden = () => {
    if (!formVersprechen) {
      formVersprechen = (async () => {
        try {
          if (!customElements.get("ha-form") && window.loadCardHelpers) {
            const helpers = await window.loadCardHelpers();
            const c = await helpers.createCardElement({ type: "entities", entities: [] });
            if (c && c.constructor && c.constructor.getConfigElement) await c.constructor.getConfigElement();
          }
        } catch (e) {
          /* dann bleibt der Code-Editor */
        }
      })();
    }
    return formVersprechen.then(() => customElements.whenDefined("ha-form"));
  };

  const hexZuRgb = (s) => {
    const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(s || "").trim());
    if (!m) return undefined;
    const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  };
  const rgbZuHex = (rgb) =>
    Array.isArray(rgb) && rgb.length === 3
      ? "#" + rgb.map((n) => Math.max(0, Math.min(255, Math.round(Number(n) || 0))).toString(16).padStart(2, "0")).join("")
      : undefined;
  // Farbe aus dem Farbwähler übernehmen: Standard nicht festschreiben, eigene CSS-Farben (var(--…)) behalten
  const farbeAus = (rgb, alt, standard) => {
    const hex = rgbZuHex(rgb);
    if (hex) return alt || hex !== standard ? hex : undefined;
    return alt && !hexZuRgb(alt) ? alt : undefined;
  };

  const MARKE_BLAU = "#2a78d6";
  const STUFEN_FARBEN = ["#43a047", "#ffa726", "#db4437", "#2a78d6", "#8e5bd0"];

  const ED_STYLE = `
    :host { display: block; }
    .ed { display: flex; flex-direction: column; gap: 8px; }
    h3 { margin: 16px 0 0; font-size: 1em; font-weight: 500; color: var(--primary-color); }
    .hinweis { font-size: .85em; color: var(--secondary-text-color); margin: -4px 2px 2px; line-height: 1.4; }
    .liste { display: flex; flex-direction: column; gap: 8px; }
    .eintrag { border: 1px solid var(--divider-color, rgba(127, 127, 127, .3)); border-radius: 10px; padding: 4px 8px 6px; }
    .leiste { display: flex; align-items: center; gap: 2px; }
    .leiste .nr { flex: 1; min-width: 0; font-size: .9em; color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .punkt { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; }
    .kn { border: 0; background: none; color: var(--secondary-text-color); padding: 4px; border-radius: 50%; cursor: pointer; display: inline-flex; }
    .kn:hover { background: rgba(127, 127, 127, .15); }
    .kn[disabled] { opacity: .35; cursor: default; background: none; }
    .kn.rot { color: var(--error-color, #db4437); }
    .kn ha-icon { --mdc-icon-size: 20px; }
    .tk { align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--divider-color, rgba(127, 127, 127, .3));
      border-radius: 18px; padding: 5px 12px 5px 8px; background: none; color: var(--primary-color); font: inherit; font-size: .92em; cursor: pointer; }
    .tk ha-icon { --mdc-icon-size: 18px; }
    .neu { display: block; border: 1px dashed var(--divider-color, rgba(127, 127, 127, .4)); border-radius: 10px; padding: 6px 8px 2px; }
  `;

  const knopf = (icon, titel, cls) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "kn" + (cls ? ` ${cls}` : "");
    b.title = titel;
    b.setAttribute("aria-label", titel);
    b.innerHTML = `<ha-icon icon="${icon}"></ha-icon>`;
    return b;
  };
  const textKnopf = (icon, text) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tk";
    b.innerHTML = `<ha-icon icon="${icon}"></ha-icon><span>${esc(text)}</span>`;
    return b;
  };

  const ED_LABEL = {
    entity: "Entität",
    name: "Name",
    min: "Minimum",
    max: "Maximum",
    needle: "Zeiger",
    from: "ab Wert",
    color: "Farbe",
    form: "Form",
    farbe: "Farbe",
    gestrichelt: "Gestrichelt",
    attribut_stand: "Attribut mit der Uhrzeit (optional)",
    neu: "Marke hinzufügen",
  };
  const ED_HILFE = {
    name: "Leer = Name der Entität.",
    needle: "Aus = gefüllter Bogen statt Zeiger.",
    gestrichelt: "Nur bei Strichen.",
    attribut_stand: "Erscheint in der Legende als „(Stand 07:30)“.",
    neu: "Entität mit einem Wert derselben Einheit auswählen.",
  };
  const KOPF_SCHEMA = [
    { name: "entity", required: true, selector: { entity: {} } },
    { name: "name", selector: { text: {} } },
    {
      name: "",
      type: "grid",
      schema: [
        { name: "min", selector: { number: { mode: "box", step: "any" } } },
        { name: "max", selector: { number: { mode: "box", step: "any" } } },
      ],
    },
    { name: "needle", selector: { boolean: {} } },
  ];
  const STUFE_SCHEMA = [
    {
      name: "",
      type: "grid",
      schema: [
        { name: "from", selector: { number: { mode: "box", step: "any" } } },
        { name: "color", selector: { color_rgb: {} } },
      ],
    },
  ];
  const MARKE_SCHEMA = [
    { name: "entity", required: true, selector: { entity: {} } },
    {
      name: "",
      type: "grid",
      schema: [
        { name: "name", selector: { text: {} } },
        {
          name: "form",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "strich", label: "Strich quer über den Bogen" },
                { value: "dreieck", label: "Dreieck außen am Bogen" },
              ],
            },
          },
        },
      ],
    },
    {
      name: "",
      type: "grid",
      schema: [
        { name: "farbe", selector: { color_rgb: {} } },
        { name: "gestrichelt", selector: { boolean: {} } },
      ],
    },
    { name: "attribut_stand", selector: { attribute: {} }, context: { filter_entity: "entity" } },
  ];
  const NEU_SCHEMA = [{ name: "neu", selector: { entity: {} } }];
  const ORDNUNG = ["type", "entity", "name", "min", "max", "needle", "segments", "marken"];

  class TachoMarkenCardEditor extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._cfg = {};
    }

    set hass(hass) {
      this._hass = hass;
      this.shadowRoot.querySelectorAll("ha-form").forEach((f) => {
        f.hass = hass;
      });
    }

    setConfig(config) {
      this._cfg = { ...(config || {}) };
      this._zeichnen();
    }

    connectedCallback() {
      if (this._gestartet) return;
      this._gestartet = true;
      haFormLaden().then(() => {
        this._bereit = true;
        this._zeichnen();
      });
    }

    _liste(k) {
      return (Array.isArray(this._cfg[k]) ? this._cfg[k] : []).map((x) => ({ ...(x || {}) }));
    }

    _form(schema, onChange) {
      const f = document.createElement("ha-form");
      f.computeLabel = (s) => ED_LABEL[s.name] || s.name;
      f.computeHelper = (s) => ED_HILFE[s.name] || "";
      f.hass = this._hass;
      f.schema = schema;
      f.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        onChange({ ...((ev.detail && ev.detail.value) || {}) });
      });
      return f;
    }

    _daten(f, d) {
      if (f && JSON.stringify(f.data) !== JSON.stringify(d)) f.data = d;
    }

    // Aufbau nur, wenn sich die Zahl der Farbbereiche oder Marken ändert – sonst nur neue Daten
    // (so bleibt beim Tippen der Fokus im Feld)
    _zeichnen() {
      if (!this._bereit) return;
      const c = this._cfg;
      const stufen = this._liste("segments");
      const marken = this._liste("marken");
      const bau = `${stufen.length}|${marken.length}`;
      if (bau !== this._bau) {
        this._bau = bau;
        this._aufbauen(stufen.length, marken.length);
      }
      this._daten(this._kopf, {
        entity: c.entity || "",
        name: c.name || "",
        min: c.min === undefined || c.min === "" ? 0 : Number(c.min),
        max: c.max === undefined || c.max === "" ? 100 : Number(c.max),
        needle: c.needle !== false,
      });
      stufen.forEach((s, i) => {
        this._daten(this._stufenFormen[i], { from: Number.isFinite(Number(s.from)) ? Number(s.from) : undefined, color: hexZuRgb(s.color) });
        this._stufenKoepfe[i].innerHTML = `<span class="punkt" style="background:${esc(s.color || "transparent")}"></span>Farbbereich ${i + 1}`;
      });
      marken.forEach((mk, i) => {
        const farbe = mk.farbe || MARKE_BLAU;
        this._daten(this._markenFormen[i], {
          entity: mk.entity || "",
          name: mk.name || "",
          form: mk.form === "dreieck" ? "dreieck" : "strich",
          farbe: hexZuRgb(farbe),
          gestrichelt: !!mk.gestrichelt,
          attribut_stand: mk.attribut_stand || "",
        });
        const st = mk.entity && this._hass ? this._hass.states[mk.entity] : null;
        const name = mk.name || (st && st.attributes.friendly_name) || mk.entity || "";
        this._markenKoepfe[i].innerHTML = `<span class="punkt" style="background:${esc(farbe)}"></span>Marke ${i + 1}${name ? ` · ${esc(name)}` : ""}`;
      });
    }

    _eintrag(liste, titel, i, n, mitPfeilen, onChange, schema, art) {
      const box = document.createElement("div");
      box.className = "eintrag";
      box.dataset[art] = String(i);
      const leiste = document.createElement("div");
      leiste.className = "leiste";
      const nr = document.createElement("span");
      nr.className = "nr";
      leiste.appendChild(nr);
      if (mitPfeilen) {
        const hoch = knopf("mdi:arrow-up", "nach oben");
        const runter = knopf("mdi:arrow-down", "nach unten");
        hoch.disabled = i === 0;
        runter.disabled = i === n - 1;
        hoch.addEventListener("click", () => this._verschieben(art, i, -1));
        runter.addEventListener("click", () => this._verschieben(art, i, 1));
        leiste.append(hoch, runter);
      }
      const weg = knopf("mdi:delete-outline", titel, "rot");
      weg.addEventListener("click", () => this._entfernen(art, i));
      leiste.appendChild(weg);
      const f = this._form(schema, onChange);
      box.append(leiste, f);
      liste.appendChild(box);
      return { f, nr };
    }

    _aufbauen(nStufen, nMarken) {
      const root = this.shadowRoot;
      root.innerHTML = `<style>${ED_STYLE}</style><div class="ed"></div>`;
      const ed = root.querySelector(".ed");
      this._kopf = this._form(KOPF_SCHEMA, (v) => this._kopfGeaendert(v));
      ed.appendChild(this._kopf);

      const h1 = document.createElement("h3");
      h1.textContent = "Farbbereiche";
      const t1 = document.createElement("div");
      t1.className = "hinweis";
      t1.textContent = "Wie bei der Tacho-Karte: ab welchem Wert welche Farbe gilt. Mit Zeiger ist der ganze Bogen eingefärbt, ohne Zeiger der Bogen bis zum Wert.";
      const l1 = document.createElement("div");
      l1.className = "liste";
      ed.append(h1, t1, l1);
      this._stufenFormen = [];
      this._stufenKoepfe = [];
      for (let i = 0; i < nStufen; i += 1) {
        const { f, nr } = this._eintrag(l1, "Farbbereich entfernen", i, nStufen, false, (v) => this._stufeGeaendert(i, v), STUFE_SCHEMA, "stufe");
        this._stufenFormen.push(f);
        this._stufenKoepfe.push(nr);
      }
      const plus = textKnopf("mdi:plus", "Farbbereich hinzufügen");
      plus.addEventListener("click", () => this._stufeNeu());
      ed.appendChild(plus);

      const h2 = document.createElement("h3");
      h2.textContent = "Marken";
      const t2 = document.createElement("div");
      t2.className = "hinweis";
      t2.textContent = "Weitere Werte derselben Einheit, z. B. eine Prognose. Die erste Marke liegt oben.";
      const l2 = document.createElement("div");
      l2.className = "liste";
      ed.append(h2, t2, l2);
      this._markenFormen = [];
      this._markenKoepfe = [];
      for (let i = 0; i < nMarken; i += 1) {
        const { f, nr } = this._eintrag(l2, "Marke entfernen", i, nMarken, true, (v) => this._markeGeaendert(i, v), MARKE_SCHEMA, "marke");
        this._markenFormen.push(f);
        this._markenKoepfe.push(nr);
      }
      const neu = this._form(NEU_SCHEMA, (v) => {
        if (!v.neu) return;
        neu.data = { neu: "" };
        this._senden({ ...this._cfg, marken: [...this._liste("marken"), { entity: v.neu }] });
      });
      neu.className = "neu";
      neu.data = { neu: "" };
      ed.appendChild(neu);
    }

    _kopfGeaendert(v) {
      const c = { ...this._cfg };
      if (v.entity) c.entity = v.entity;
      else delete c.entity;
      if (v.name) c.name = v.name;
      else delete c.name;
      for (const [k, standard] of [["min", 0], ["max", 100]]) {
        const n = v[k] === undefined || v[k] === null || v[k] === "" ? NaN : Number(v[k]);
        // den Standardwert nur schreiben, wenn er schon in der Konfiguration stand
        if (Number.isFinite(n) && !(n === standard && this._cfg[k] === undefined)) c[k] = n;
        else if (!Number.isFinite(n)) delete c[k];
      }
      if (v.needle === false) c.needle = false;
      else delete c.needle;
      this._senden(c);
    }

    _stufeGeaendert(i, v) {
      const stufen = this._liste("segments");
      const alt = stufen[i] || {};
      const neu = { ...alt };
      const n = v.from === undefined || v.from === null || v.from === "" ? NaN : Number(v.from);
      if (Number.isFinite(n)) neu.from = n;
      const farbe = farbeAus(v.color, alt.color, undefined);
      if (farbe) neu.color = farbe;
      stufen[i] = neu;
      this._senden({ ...this._cfg, segments: stufen });
    }

    _stufeNeu() {
      const stufen = this._liste("segments");
      const min = Number.isFinite(Number(this._cfg.min)) ? Number(this._cfg.min) : 0;
      const max = Number.isFinite(Number(this._cfg.max)) ? Number(this._cfg.max) : 100;
      const werte = stufen.map((s) => Number(s.from)).filter(Number.isFinite);
      const schritt = Math.max((max - min) / 4, Number.EPSILON);
      let from = werte.length ? Math.max(...werte) + schritt : min;
      if (from >= max) from = werte.length ? Math.max(...werte) : min;
      from = Math.round(from * 100) / 100;
      stufen.push({ from, color: STUFEN_FARBEN[stufen.length % STUFEN_FARBEN.length] });
      this._senden({ ...this._cfg, segments: stufen });
    }

    _markeGeaendert(i, v) {
      const marken = this._liste("marken");
      const alt = marken[i] || {};
      const neu = { ...alt };
      if (v.entity) neu.entity = v.entity; // leeren geht nicht – zum Entfernen den Papierkorb nehmen
      if (v.entity && v.entity !== alt.entity) delete neu.attribut_stand;
      if (v.name) neu.name = v.name;
      else delete neu.name;
      if (v.form === "dreieck") neu.form = "dreieck";
      else delete neu.form;
      const farbe = farbeAus(v.farbe, alt.farbe, MARKE_BLAU);
      if (farbe) neu.farbe = farbe;
      else delete neu.farbe;
      if (v.gestrichelt === true) neu.gestrichelt = true;
      else delete neu.gestrichelt;
      if (v.attribut_stand && !(v.entity && v.entity !== alt.entity)) neu.attribut_stand = v.attribut_stand;
      else delete neu.attribut_stand;
      marken[i] = neu;
      this._senden({ ...this._cfg, marken });
    }

    _verschieben(art, i, d) {
      const k = art === "stufe" ? "segments" : "marken";
      const liste = this._liste(k);
      const j = i + d;
      if (j < 0 || j >= liste.length) return;
      [liste[i], liste[j]] = [liste[j], liste[i]];
      this._senden({ ...this._cfg, [k]: liste });
    }

    _entfernen(art, i) {
      const k = art === "stufe" ? "segments" : "marken";
      const liste = this._liste(k);
      liste.splice(i, 1);
      const c = { ...this._cfg, [k]: liste };
      if (k === "segments" && !liste.length) delete c.segments;
      this._senden(c);
    }

    _senden(c) {
      // feste Reihenfolge, damit der Code-Editor übersichtlich bleibt
      const aus = {};
      ORDNUNG.forEach((k) => {
        if (c[k] !== undefined) aus[k] = c[k];
      });
      Object.keys(c).forEach((k) => {
        if (!(k in aus)) aus[k] = c[k];
      });
      this._cfg = aus;
      this._zeichnen();
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: aus }, bubbles: true, composed: true }));
    }
  }

  if (!customElements.get("tacho-marken-card-editor")) customElements.define("tacho-marken-card-editor", TachoMarkenCardEditor);
  customElements.define("tacho-marken-card", TachoMarkenCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "tacho-marken-card",
    name: "peBs Tacho mit Marken",
    description: "Tacho wie die Gauge-Karte, mit Markierungsstrichen für weitere Werte (z. B. Prognose).",
    preview: false,
  });
  console.info(`%c TACHO-MARKEN-CARD %c ${TMK_VERSION} `, "background:#2a78d6;color:#fff", "background:#ddd;color:#000");
}

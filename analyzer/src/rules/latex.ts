// A formula as Google's math OCR writes it, in LaTeX, as the text the
// rules read: "\tau^{\prime}" is "τ′", "\Gamma\vdashe:\tau" is "Γ⊢e:τ".
// Google runs a command into the letters after it ("\mapstoe" for "↦ e"),
// so a command is the longest one known that the letters begin with. A
// fraction is its numerator, a slash and its denominator; scripts stand
// on the line; an accent goes over its letter.

const SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ",
  pi: "π", rho: "ρ", varrho: "ϱ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  vdash: "⊢", dashv: "⊣", vDash: "⊨", models: "⊨", Vdash: "⊩", mapsto: "↦", longmapsto: "⟼", rightarrow: "→", to: "→", longrightarrow: "⟶", leftarrow: "←", gets: "←", longleftarrow: "⟵",
  Rightarrow: "⇒", Longrightarrow: "⟹", Leftarrow: "⇐", leftrightarrow: "↔", Leftrightarrow: "⇔", iff: "⇔", hookrightarrow: "↪", leadsto: "⇝", rightsquigarrow: "⇝", Downarrow: "⇓", downarrow: "↓", uparrow: "↑",
  prime: "′", notin: "∉", in: "∈", ni: "∋", emptyset: "∅", varnothing: "∅", le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", lesssim: "≲", gtrsim: "≳", prec: "≺", preceq: "⪯", succ: "≻", succeq: "⪰",
  bigcup: "⋃", bigcap: "⋂", cup: "∪", cap: "∩", sqcup: "⊔", sqcap: "⊓", uplus: "⊎", setminus: "∖", subset: "⊂", subseteq: "⊆", supset: "⊃", supseteq: "⊇", sqsubseteq: "⊑", sqsupseteq: "⊒",
  dagger: "†", ddagger: "‡", times: "×", cdot: "·", cdots: "⋯", ldots: "…", dots: "…", circ: "∘", bullet: "•", star: "⋆", ast: "∗", oplus: "⊕", otimes: "⊗", pm: "±",
  forall: "∀", exists: "∃", nexists: "∄", neg: "¬", lnot: "¬", wedge: "∧", land: "∧", vee: "∨", lor: "∨", top: "⊤", bot: "⊥", equiv: "≡", sim: "∼", simeq: "≃", approx: "≈", cong: "≅", triangleq: "≜", doteq: "≐",
  infty: "∞", partial: "∂", nabla: "∇", sum: "∑", prod: "∏", int: "∫", langle: "⟨", rangle: "⟩", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉", lbrack: "[", rbrack: "]", lbrace: "{", rbrace: "}",
  mid: "|", vert: "|", parallel: "∥", perp: "⊥", triangleright: "▷", triangleleft: "◁", rhd: "▷", lhd: "◁", ell: "ℓ", hbar: "ℏ", Box: "□", Diamond: "◇", square: "□", checkmark: "✓",
  quad: " ", qquad: " ", left: "", right: "", big: "", Big: "", bigg: "", Bigg: "", displaystyle: "", textstyle: "", limits: "", nolimits: "",
};
// What a command over one argument does to it: an accent over its first
// letter, or nothing at all (a face, a line drawn over or under).
const OVER: Record<string, string> = {
  hat: "̂", widehat: "̂", tilde: "̃", widetilde: "̃", bar: "̄", overline: "̄", vec: "⃗", dot: "̇", ddot: "̈", check: "̌", acute: "́", grave: "̀",
  underline: "", overleftrightarrow: "", overrightarrow: "", overleftarrow: "", underbrace: "", overbrace: "", mathrm: "", mathit: "", mathbf: "", mathsf: "", mathtt: "", mathcal: "", mathbb: "", mathfrak: "",
  text: "", textrm: "", textit: "", textbf: "", textsf: "", texttt: "", operatorname: "", boldsymbol: "", bm: "", sqrt: "√",
};
const NAMES = [...Object.keys(SYMBOLS), ...Object.keys(OVER), "frac", "dfrac", "tfrac", "begin", "end"].sort((a, b) => b.length - a.length);

export function plain(latex: string): string {
  const s = latex;
  // The group or the one character at `i`: its text, and where it ends.
  const argument = (i: number): [string, number] => {
    while (s[i] === " ") i += 1;
    if (s[i] === "{") {
      const [inside, end] = until(i + 1, "}");
      return [inside, Math.min(s.length, end + 1)];
    }
    if (s[i] === "\\") return command(i);
    return i < s.length ? [s[i], i + 1] : ["", i];
  };
  const command = (i: number): [string, number] => {
    const next = s[i + 1];
    if (next === undefined) return ["", i + 1];
    if (!/[A-Za-z]/.test(next)) return [next === "\\" ? " " : next === "," || next === ";" || next === ":" || next === "!" || next === " " ? " " : next, i + 2];
    const letters = /^[A-Za-z]+/.exec(s.slice(i + 1))![0];
    const name = NAMES.find((n) => letters.startsWith(n));
    // A command not known is its letters: a word Google set a stroke before.
    if (!name) return [letters, i + 1 + letters.length];
    const after = i + 1 + name.length;
    if (name === "frac" || name === "dfrac" || name === "tfrac") {
      const [over, a] = argument(after);
      const [under, b] = argument(a);
      return [`${over.trim()} / ${under.trim()}`, b];
    }
    if (name === "begin" || name === "end") {
      const [, a] = s[after] === "{" ? argument(after) : ["", after];
      return [" ", a];
    }
    if (name in OVER) {
      const [inside, a] = argument(after);
      const mark = OVER[name];
      if (mark === "√") return [`√${inside}`, a];
      const first = Array.from(inside)[0] ?? "";
      return [mark && first ? (first + mark).normalize("NFC") + inside.slice(first.length) : inside, a];
    }
    return [SYMBOLS[name], after];
  };
  // The text from `i` to the brace that closes the group begun before it.
  const until = (i: number, close: string): [string, number] => {
    let out = "";
    while (i < s.length && s[i] !== close) {
      const c = s[i];
      if (c === "\\") { const [text, end] = command(i); out += text; i = end; }
      else if (c === "{") { const [text, end] = until(i + 1, "}"); out += text; i = Math.min(s.length, end + 1); }
      else if (c === "^" || c === "_") { const [text, end] = argument(i + 1); out += text; i = end; }
      else if (c === "~") { out += " "; i += 1; }
      else if (c === "&") { out += " "; i += 1; }
      else if (c === "}") i += 1; // closes nothing: dropped
      else { out += c; i += 1; }
    }
    return [out, i];
  };
  let out = "", i = 0;
  while (i < s.length) {
    const [text, end] = until(i, "\u0000");
    out += text;
    i = end + 1;
  }
  return out.replace(/\s+/g, " ").trim();
}

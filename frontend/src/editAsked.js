// A paper whose details were asked to be edited from somewhere that is
// not its jacket (the pencil on its row in the nook): the jacket takes
// the ask once it has read the paper, and opens on its details. One ask
// at a time, and an ask is taken once.
let asked = null;

export const askEdit = (sha256) => { asked = sha256; };

export const takeEditAsked = (sha256) => {
  if (!asked || asked !== sha256) return false;
  asked = null;
  return true;
};

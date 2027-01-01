// Let go of a video before it is dropped: its controls taken off and its
// source emptied while it is still there. Safari's own controls go on
// listening to a video's tracks after the video itself is gone, and in
// Safari 26.6 an event that reaches them then throws ("Can't find variable:
// EmptyRanges", or on an iPhone a bare "Script error."). With the controls
// off they stop listening, and with no source there are no tracks left to
// tell them of.
export function letGo(video) {
  video.removeAttribute('controls');
  video.pause();
  video.removeAttribute('src');
  video.replaceChildren();
  video.load();
}

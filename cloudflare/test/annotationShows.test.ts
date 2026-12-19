// The piece of its page a clip or ink covers, as a dig's subject says it.
import { describe, expect, it } from "vitest";

import { annotationPoint, annotationShows } from "../src/routes/projects";

describe("what a dig on a clip or on ink shows", () => {
  it("is the clip's own rectangle, on the page it was cut from", () => {
    const body = JSON.stringify({ source: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, frame: { x: 0, y: 0, w: 1, h: 1 } });
    expect(annotationShows({ annotation_kind: "clip", annotation_page: 4, annotation_body: body })).toEqual({ page: 4, x: 0.1, y: 0.2, w: 0.5, h: 0.25 });
    const telescope = JSON.stringify({ source: { x: 0.1, y: 0.2, w: 0.5, h: 0.25, page: 9 }, frame: { x: 0, y: 0, w: 1, h: 1 } });
    expect(annotationShows({ annotation_kind: "clip", annotation_page: 4, annotation_body: telescope })?.page).toBe(9);
  });

  it("is the box around ink, measured from the top, with its strokes", () => {
    const body = JSON.stringify({ points: [{ x: 0.2, y: 0.7 }, { x: 0.8, y: 0.7 }], color: "#e0b84a", width: 0.02, opacity: 0.4 });
    expect(annotationShows({ annotation_kind: "ink", annotation_page: 2, annotation_body: body })).toEqual({
      page: 2, x: 0.19, y: 0.29, w: 0.62, h: 0.02,
      ink: [{ points: [[0.2, 0.3], [0.8, 0.3]], color: "#e0b84a", width: 0.02, opacity: 0.4, shape: "flat" }],
    });
  });

  it("takes in every stroke painted with it", () => {
    const line = (y: number, to: number) => ({ points: [{ x: 0.2, y }, { x: to, y }], width: 0.02 });
    const shows = annotationShows({ annotation_kind: "ink", annotation_page: 2, annotation_body: JSON.stringify(line(0.7, 0.8)), annotation_group: JSON.stringify([line(0.7, 0.8), line(0.68, 0.5)]) });
    expect(shows?.ink).toHaveLength(2);
    expect(shows).toMatchObject({ y: 0.29, h: 0.04 });
  });

  it("leaves the strokes out when they are too many points to send", () => {
    const points = Array.from({ length: 700 }, (_, i) => ({ x: 0.1 + i / 1000, y: 0.5 }));
    const shows = annotationShows({ annotation_kind: "ink", annotation_page: 1, annotation_body: JSON.stringify({ points }) });
    expect(shows?.ink).toBeUndefined();
    expect(shows?.w).toBeGreaterThan(0.69);
  });

  it("is nothing for an anchor, which is a point", () => {
    expect(annotationShows({ annotation_kind: "anchor", annotation_page: 3, annotation_body: JSON.stringify({ anchor: { type: "point", x: 0.5, y: 0.5 } }) })).toBeNull();
  });
});

describe("where an anchor stands on its page", () => {
  it("is its point, across and down from the top", () => {
    expect(annotationPoint({ annotation_kind: "anchor", annotation_page: 3, annotation_body: JSON.stringify({ anchor: { type: "point", x: 0.25, y: 0.7 } }) })).toEqual({ x: 0.25, y: 0.3 });
  });

  it("is nothing for ink, a clip, or an anchor with no point", () => {
    expect(annotationPoint({ annotation_kind: "ink", annotation_page: 3, annotation_body: JSON.stringify({ points: [{ x: 0.2, y: 0.7 }] }) })).toBeNull();
    expect(annotationPoint({ annotation_kind: "anchor", annotation_page: 3, annotation_body: "{}" })).toBeNull();
    expect(annotationPoint({ annotation_kind: "anchor", annotation_page: 3, annotation_body: "not json" })).toBeNull();
  });
});

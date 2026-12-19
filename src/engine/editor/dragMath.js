/** Position math for DragList (pure, so it can be tested). */

/** Where an item dragged by `dy` would land. */
export function dropIndex(heights, from, dy) {
  let to = from;
  if (dy > 0) {
    let acc = 0;
    for (let j = from + 1; j < heights.length; j++) {
      if (dy > acc + heights[j] / 2) {
        to = j;
        acc += heights[j];
      } else break;
    }
  } else if (dy < 0) {
    let acc = 0;
    for (let j = from - 1; j >= 0; j--) {
      if (-dy > acc + heights[j] / 2) {
        to = j;
        acc += heights[j];
      } else break;
    }
  }
  return to;
}

/** How far item `i` slides while `from` is dragged over `to`. */
export function shiftFor(i, from, to, draggedHeight) {
  if (from < to && i > from && i <= to) return -draggedHeight;
  if (to < from && i >= to && i < from) return draggedHeight;
  return 0;
}

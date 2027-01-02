// Values inside a sentence: nothing is printed for a missing one, as in JSX.
export const text = (x) => (x == null || x === false || x === true ? "" : Array.isArray(x) ? x.join("") : x);

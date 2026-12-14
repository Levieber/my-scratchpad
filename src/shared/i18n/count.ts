/** A count with its noun, the number written `lang`'s way: "1 page", "1,200 pages". */
export const counter = (lang: string) => {
  const numbers = new Intl.NumberFormat(lang);
  return (n: number, one: string, many: string) => `${numbers.format(n)} ${n === 1 ? one : many}`;
};

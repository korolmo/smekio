import type {Dimensions, Room} from './confirm';

export interface Result {
  limits: Dimensions;
  remaining: Dimensions;
  verdict: 'deficit' | 'tight' | 'fit';
}
export function fit(room: Room, furniture: Dimensions, gap: number): Result {
  if (!Number.isSafeInteger(gap) || gap < 0 ||
      [...room.dimensions, ...furniture].some(n => !Number.isSafeInteger(n) || n <= 0))
    throw new RangeError('Проверьте размеры и зазор');
  const limits = room.dimensions.map((n,i)=>n-gap*(i===2?1:2)) as Dimensions;
  if (limits.some(n=>n<=0)) throw new RangeError('Зазор слишком большой для ниши');
  const remaining = limits.map((n,i)=>n-furniture[i]) as Dimensions;
  const min = Math.min(...remaining);
  return {limits, remaining, verdict: min<0?'deficit':min===0?'tight':'fit'};
}

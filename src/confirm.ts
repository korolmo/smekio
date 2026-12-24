import type {PhotoDoc} from './document';

export type Dimensions = [number, number, number];
export type Assignment = {id: string} | {ticks: number};
export type Assignments = [Assignment, Assignment, Assignment];
export interface Room {
  dimensions: Dimensions;
  id: string;
  revision: number;
}
export function confirmRoom(doc: PhotoDoc, fields: Assignments): Room {
  const values = fields.map(field => {
    const mark = 'id' in field ? doc.marks.find(m => m.id === field.id) : undefined;
    const ticks = 'ticks' in field ? field.ticks : mark?.kind === 'dimension' ? mark.value.ticks : 0;
    if (!Number.isSafeInteger(ticks) || ticks <= 0) throw new RangeError('Подтвердите все размеры');
    return ticks;
  }) as Dimensions;
  return {dimensions: values, id: doc.id, revision: doc.revision};
}

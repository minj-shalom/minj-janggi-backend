import { registerDecorator, ValidationOptions } from 'class-validator';

const KINDS = [
  'general',
  'guard',
  'elephant',
  'horse',
  'chariot',
  'cannon',
  'soldier',
];

/** 10행 x 9열이고 각 칸이 null 또는 { side: cho|han, kind } 인지 (모양만 확인, 규칙은 서비스에서) */
export function isBoardShape(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 10) return false;
  return value.every(
    (row) =>
      Array.isArray(row) &&
      row.length === 9 &&
      row.every(
        (cell) =>
          cell === null ||
          (typeof cell === 'object' &&
            (cell.side === 'cho' || cell.side === 'han') &&
            KINDS.includes(cell.kind) &&
            Object.keys(cell).length === 2),
      ),
  );
}

export function IsJanggiBoard(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isJanggiBoard',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) => isBoardShape(value),
        defaultMessage: () =>
          '보드는 10행 x 9열이고, 각 칸은 null 또는 { side, kind } 여야 합니다.',
      },
    });
}

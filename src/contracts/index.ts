// Контракты между модулями: типы и интерфейсы. Модули импортируют друг друга только отсюда.
// Изменение = ADR + задачи владельцам затронутых модулей (docs/architecture/contracts/README.md).
export type * from './tiles.ts';
export type * from './ports.ts';
export * from './protocol.ts';
export * from './planner.ts';

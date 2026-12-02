import { describe, expect, it } from 'vitest';
import { FAB_MIN_Y, nextFabAction } from './fabVisibility';

describe('nextFabAction', () => {
  it('aparece ao subir a página, longe do topo', () => {
    expect(nextFabAction(900, 1000)).toBe('show');
    expect(nextFabAction(FAB_MIN_Y + 1, FAB_MIN_Y + 50)).toBe('show');
  });
  it('some ao descer', () => {
    expect(nextFabAction(1000, 900)).toBe('hide');
  });
  it('some perto do topo, onde a barra de registro já aparece', () => {
    expect(nextFabAction(FAB_MIN_Y, 600)).toBe('hide');
    expect(nextFabAction(0, 50)).toBe('hide');
  });
  it('ignora movimentos pequenos (tremida do dedo)', () => {
    expect(nextFabAction(900, 905)).toBe('keep');
    expect(nextFabAction(905, 900)).toBe('keep');
  });
});

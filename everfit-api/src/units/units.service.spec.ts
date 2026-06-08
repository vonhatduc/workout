import { BadRequestException } from '@nestjs/common';
import { WEIGHT_UNIT_REGISTRY } from '../config/units.config';
import { UnitsService } from './units.service';

describe('UnitsService', () => {
  // The registry is a plain constructor arg, so we instantiate directly.
  const service = new UnitsService(WEIGHT_UNIT_REGISTRY);

  describe('toKg', () => {
    it('leaves kg unchanged', () => {
      expect(service.toKg(100, 'kg')).toBe(100);
    });

    it('converts lb to kg and rounds to 2dp', () => {
      // 1 * 0.45359237 = 0.45359237 -> rounded -> 0.45 (proves rounding, not raw factor)
      expect(service.toKg(1, 'lb')).toBe(0.45);
      // 100 * 0.45359237 = 45.359237 -> 45.36
      expect(service.toKg(100, 'lb')).toBe(45.36);
    });
  });

  describe('fromKg', () => {
    it('leaves kg unchanged', () => {
      expect(service.fromKg(100, 'kg')).toBe(100);
    });

    it('converts kg to lb and rounds', () => {
      // 45.36 / 0.45359237 = 100.0016... -> 100
      expect(service.fromKg(45.36, 'lb')).toBe(100);
    });
  });

  describe('convert — kg <-> lb both ways', () => {
    it('kg -> lb', () => {
      // 100 / 0.45359237 = 220.462... -> 220.46
      expect(service.convert(100, 'kg', 'lb')).toBe(220.46);
    });

    it('lb -> kg (round-trips back to the original)', () => {
      // 220.46 * 0.45359237 = 99.999... -> rounded -> 100
      expect(service.convert(220.46, 'lb', 'kg')).toBe(100);
    });
  });

  describe('registry introspection', () => {
    it('exposes the supported units', () => {
      expect(service.getSupportedUnits()).toEqual(['kg', 'lb']);
    });

    it('reports support correctly', () => {
      expect(service.isSupported('kg')).toBe(true);
      expect(service.isSupported('lb')).toBe(true);
      expect(service.isSupported('stone')).toBe(false);
    });
  });

  describe('unsupported unit', () => {
    it('throws BadRequestException with the supported list', () => {
      expect(() => service.toKg(1, 'stone')).toThrow(BadRequestException);
      expect(() => service.toKg(1, 'stone')).toThrow(/Supported: kg, lb/);
    });
  });

  describe('swappable registry (DI)', () => {
    it('honors a custom registry with an extra unit — adding a unit is one line', () => {
      const withStone = new UnitsService({
        ...WEIGHT_UNIT_REGISTRY,
        stone: 6.35029318,
      });
      expect(withStone.isSupported('stone')).toBe(true);
      // 1 stone = 6.35029318 kg -> 6.35
      expect(withStone.toKg(1, 'stone')).toBe(6.35);
      expect(withStone.getSupportedUnits()).toContain('stone');
    });
  });
});

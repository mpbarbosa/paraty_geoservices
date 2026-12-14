import {
  isStreetLike,
  parseLabel,
  resolveStateCode,
  normalizeCountry,
  toGeoAddress,
} from '../../../src/infrastructure/providers/AwsAddressMapper';
import type { AwsReverseGeocodeResponse } from '../../../src/infrastructure/providers/AwsGeocoder';

describe('AwsAddressMapper', () => {
  describe('parseLabel', () => {
    it('should return nulls for a non-string label', () => {
      expect(parseLabel(null, null, null)).toEqual({
        street: null,
        neighborhood: null,
        referencePlaceName: null,
      });
      expect(parseLabel(undefined, undefined, undefined)).toEqual({
        street: null,
        neighborhood: null,
        referencePlaceName: null,
      });
      expect(parseLabel(42, null, null)).toEqual({
        street: null,
        neighborhood: null,
        referencePlaceName: null,
      });
    });

    it('should return nulls for an empty string label', () => {
      expect(parseLabel('', null, null)).toEqual({
        street: null,
        neighborhood: null,
        referencePlaceName: null,
      });
    });

    it('should extract the street from the first label segment', () => {
      const result = parseLabel('Rua das Flores, Jardins, São Paulo', null, null);
      expect(result.street).toBe('Rua das Flores');
    });

    it('should strip the address number suffix from the street', () => {
      const result = parseLabel('Avenida Paulista 1234, Bela Vista, São Paulo', '1234', null);
      expect(result.street).toBe('Avenida Paulista');
    });

    it('should not strip the number if the street does not end with it', () => {
      const result = parseLabel('Rua das Flores, Jardins, São Paulo', '999', null);
      expect(result.street).toBe('Rua das Flores');
    });

    it('should extract the neighborhood from the second label segment', () => {
      const result = parseLabel('Rua A, Jardins, São Paulo', null, 'São Paulo');
      expect(result.neighborhood).toBe('Jardins');
    });

    it('should return null neighborhood when second segment is a postal code', () => {
      const result = parseLabel('Rua A, 01310-100, São Paulo', null, 'São Paulo');
      expect(result.neighborhood).toBeNull();
    });

    it('should return null neighborhood when second segment matches municipality', () => {
      const result = parseLabel('Marco Zero, Recife, 50030-230, BRA', null, 'Recife');
      expect(result.neighborhood).toBeNull();
    });

    it('should return null neighborhood when label has only one segment', () => {
      const result = parseLabel('Rua Isolada', null, null);
      expect(result.neighborhood).toBeNull();
    });
  });

  describe('parseLabel — points of interest (real AWS labels)', () => {
    const SP = 'São Paulo';

    it('returns a place before the street as referencePlaceName, not as the street', () => {
      expect(
        parseLabel('Bella Shoes, Rua Fernandes Vieira 201, Belém, São Paulo, 03059-023, BRA', '201', SP),
      ).toEqual({ street: 'Rua Fernandes Vieira', neighborhood: 'Belém', referencePlaceName: 'Bella Shoes' });
    });

    it('handles a place named after its neighborhood', () => {
      expect(
        parseLabel('Sou Ice Belenzinho, Rua Júlio de Castilhos 922, Belém, São Paulo, 03059-005, BRA', '922', SP),
      ).toEqual({ street: 'Rua Júlio de Castilhos', neighborhood: 'Belém', referencePlaceName: 'Sou Ice Belenzinho' });
    });

    it('handles a place before a street without number', () => {
      expect(
        parseLabel('Manjericão Pizzaria, Rua Passos, Belém, São Paulo, 03058-010, BRA', undefined, SP),
      ).toEqual({ street: 'Rua Passos', neighborhood: 'Belém', referencePlaceName: 'Manjericão Pizzaria' });
    });

    it('returns a null street for a place with no street', () => {
      expect(parseLabel('Movelstore, Sé, São Paulo, 01016-000, BRA', undefined, SP)).toEqual({
        street: null,
        neighborhood: 'Sé',
        referencePlaceName: 'Movelstore',
      });
    });

    it('treats a place whose name ends in a number as a place before a typed street', () => {
      expect(
        parseLabel('Loja 25, Avenida Paulista 1000, Bela Vista, São Paulo, 01310-100, BRA', '1000', SP),
      ).toEqual({ street: 'Avenida Paulista', neighborhood: 'Bela Vista', referencePlaceName: 'Loja 25' });
    });

    it('returns no place for a plain street address', () => {
      expect(parseLabel('Rua Eloi Cerqueira 206, Belém, São Paulo, 03062-010, BRA', '206', SP)).toEqual({
        street: 'Rua Eloi Cerqueira',
        neighborhood: 'Belém',
        referencePlaceName: null,
      });
    });

    it('strips an interpolated range that contains the address number', () => {
      expect(parseLabel('Rua Toledo Barbosa 625-659, Belém, São Paulo, 03061-000, BRA', '625', SP).street).toBe(
        'Rua Toledo Barbosa',
      );
      expect(parseLabel('Largo São José do Belém 87-211, Belém, São Paulo, 03057-040, BRA', '177', SP).street).toBe(
        'Largo São José do Belém',
      );
    });

    it('recognises an abbreviated street type ("R.")', () => {
      expect(parseLabel('R. Dr. Clementino 251-317, Belém, São Paulo, 03059-030, BRA', '271', SP)).toEqual({
        street: 'R. Dr. Clementino',
        neighborhood: 'Belém',
        referencePlaceName: null,
      });
    });

    it('skips a complement segment when picking the neighborhood', () => {
      expect(parseLabel('Rua Doutor Clementino 118, Casa 1,  Belém, São Paulo, 03059-030, BRA', '118', SP)).toEqual({
        street: 'Rua Doutor Clementino',
        neighborhood: 'Belém',
        referencePlaceName: null,
      });
    });

    it('keeps a street name that ends in a different number', () => {
      expect(parseLabel('Rua 7, Centro, Goiânia, 74000-000, BRA', '50', 'Goiânia').street).toBe('Rua 7');
    });

    it('keeps a single untyped segment as the street', () => {
      expect(parseLabel('Marco Zero, Recife, 50030-230, BRA', null, 'Recife')).toEqual({
        street: 'Marco Zero',
        neighborhood: null,
        referencePlaceName: null,
      });
    });
  });

  describe('isStreetLike', () => {
    it.each(['Rua Passos', 'Avenida Paulista', 'Av. Brasil', 'Praça da Sé', 'Pça. XV', 'Rodovia Anhanguera', 'BR-116', 'Travessa A', 'Alameda Santos'])(
      'recognises "%s" as a street',
      (segment) => expect(isStreetLike(segment)).toBe(true),
    );

    it.each(['Sou Ice Belenzinho', 'Bella Shoes', 'Movelstore', 'Ruaz Bar', 'Avenue Café', 'Belém'])(
      'does not treat "%s" as a street',
      (segment) => expect(isStreetLike(segment)).toBe(false),
    );
  });

  describe('resolveStateCode', () => {
    it('should return null for a non-string region', () => {
      expect(resolveStateCode(null)).toBeNull();
      expect(resolveStateCode(undefined)).toBeNull();
      expect(resolveStateCode(42)).toBeNull();
    });

    it('should return null for an empty string region', () => {
      expect(resolveStateCode('')).toBeNull();
    });

    it('should return null for an unknown region', () => {
      expect(resolveStateCode('Unknown State')).toBeNull();
    });

    it('should resolve known Brazilian state full names', () => {
      expect(resolveStateCode('São Paulo')).toBe('SP');
      expect(resolveStateCode('Pernambuco')).toBe('PE');
      expect(resolveStateCode('Rio de Janeiro')).toBe('RJ');
      expect(resolveStateCode('Mato Grosso do Sul')).toBe('MS');
      expect(resolveStateCode('Distrito Federal')).toBe('DF');
    });
  });

  describe('normalizeCountry', () => {
    it('should return "Brasil" for an empty or absent country', () => {
      expect(normalizeCountry('')).toBe('Brasil');
      expect(normalizeCountry(null)).toBe('Brasil');
      expect(normalizeCountry(undefined)).toBe('Brasil');
    });

    it('should normalize known Brazil code variants to "Brasil"', () => {
      expect(normalizeCountry('BRA')).toBe('Brasil');
      expect(normalizeCountry('BR')).toBe('Brasil');
      expect(normalizeCountry('Brasil')).toBe('Brasil');
      expect(normalizeCountry('Brazil')).toBe('Brasil');
    });

    it('should pass through unknown country names unchanged', () => {
      expect(normalizeCountry('Argentina')).toBe('Argentina');
      expect(normalizeCountry('USA')).toBe('USA');
    });
  });

  describe('toGeoAddress', () => {
    it('should map a full AWS response to a GeoAddress', () => {
      const rawData: AwsReverseGeocodeResponse = {
        address: {
          label: 'Movelstore, Sé, São Paulo, 01016-000, BRA',
          neighborhood: 'Sé',
          municipality: 'São Paulo',
          region: 'São Paulo',
          country: 'BRA',
          postalCode: '01016-000',
        },
      };

      // "Movelstore" is a point of interest, not a street.
      expect(toGeoAddress(rawData)).toEqual({
        street: null,
        streetNumber: null,
        complement: null,
        neighborhood: 'Sé',
        city: 'São Paulo',
        metropolitanRegion: null,
        state: 'São Paulo',
        stateCode: 'SP',
        postalCode: '01016-000',
        country: 'Brasil',
        referencePlace: { name: 'Movelstore' },
      });
    });

    it('should return nulls and default country when address is absent', () => {
      const rawData: AwsReverseGeocodeResponse = {};

      expect(toGeoAddress(rawData)).toEqual({
        street: null,
        streetNumber: null,
        complement: null,
        neighborhood: null,
        city: null,
        metropolitanRegion: null,
        state: null,
        stateCode: null,
        postalCode: null,
        country: 'Brasil',
        referencePlace: null,
      });
    });

    it('should map a place + street label to street and referencePlace', () => {
      const rawData: AwsReverseGeocodeResponse = {
        address: {
          label: 'Sou Ice Belenzinho, Rua Júlio de Castilhos 922, Belém, São Paulo, 03059-005, BRA',
          addressNumber: '922',
          neighborhood: 'Belenzinho',
          municipality: 'São Paulo',
          region: 'São Paulo',
          country: 'BRA',
          postalCode: '03059-005',
        },
      };

      expect(toGeoAddress(rawData)).toEqual(
        expect.objectContaining({
          street: 'Rua Júlio de Castilhos',
          streetNumber: '922',
          neighborhood: 'Belenzinho',
          referencePlace: { name: 'Sou Ice Belenzinho' },
        }),
      );
    });

    it('should prefer an explicit address.street over the label', () => {
      const rawData: AwsReverseGeocodeResponse = {
        address: {
          label: 'Bella Shoes, Rua Fernandes Vieira 201, Belém, São Paulo, 03059-023, BRA',
          street: 'Rua Explícita',
          municipality: 'São Paulo',
        },
      };

      expect(toGeoAddress(rawData).street).toBe('Rua Explícita');
      expect(toGeoAddress(rawData).referencePlace).toEqual({ name: 'Bella Shoes' });
    });

    it('should prefer address.neighborhood over label-derived neighborhood', () => {
      const rawData: AwsReverseGeocodeResponse = {
        address: {
          label: 'Rua A, LabelBairro, São Paulo',
          neighborhood: 'NeighborhoodFromField',
          municipality: 'São Paulo',
        },
      };

      expect(toGeoAddress(rawData).neighborhood).toBe('NeighborhoodFromField');
    });

    it('should fall back to label-derived neighborhood when field is absent', () => {
      const rawData: AwsReverseGeocodeResponse = {
        address: {
          label: 'Rua A, Pinheiros, São Paulo',
          municipality: 'São Paulo',
        },
      };

      expect(toGeoAddress(rawData).neighborhood).toBe('Pinheiros');
    });
  });
});

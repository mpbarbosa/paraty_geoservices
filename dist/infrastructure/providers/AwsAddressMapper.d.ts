/**
 * Pure address-mapping helpers for the AWS reverse geocoding provider.
 *
 * All functions in this module are stateless and side-effect-free, making
 * them independently testable and reusable without instantiating AwsGeocoder.
 *
 * @module infrastructure/providers/AwsAddressMapper
 * @since 1.2.5
 * @author Marcelo Pereira Barbosa
 */
import type { GeoAddress } from '../../domain/entities/GeoAddress';
import type { AwsReverseGeocodeResponse } from './AwsGeocoder';
/**
 * Whether a label segment reads as a street: it starts with a Brazilian
 * street type ("Rua", "Av.", "Praça", …) or is a highway code ("BR-116").
 *
 * @param segment - One comma-separated segment of an AWS label.
 * @returns `true` for a street, `false` for anything else (e.g. a place name).
 */
export declare function isStreetLike(segment: string): boolean;
/**
 * Parses a label string from the AWS address response into a street, a
 * neighborhood and, for point-of-interest results, the place name.
 *
 * AWS builds the label from the most specific feature outwards, so a point of
 * interest comes **before** its street:
 *
 * ```text
 * Rua Eloi Cerqueira 206, Belém, São Paulo, 03062-010, BRA          (address)
 * Bella Shoes, Rua Fernandes Vieira 201, Belém, São Paulo, …, BRA   (place + street)
 * Movelstore, Sé, São Paulo, 01016-000, BRA                         (place, no street)
 * ```
 *
 * The place name is returned as `referencePlaceName`, never as the street.
 * Country, postal code and municipality are peeled off the end; the segment
 * left just before the municipality is the neighborhood candidate, and
 * complements such as "Casa 1" are skipped. A single segment that is not
 * recognisably a street is still returned as the street.
 *
 * @param label         - Raw label string from the AWS address response.
 * @param addressNumber - Street number to strip from the street, if any.
 * @param municipality  - Municipality name used to find the end of the street part.
 * @returns Parsed `street`, `neighborhood` and `referencePlaceName` (each may be `null`).
 */
export declare function parseLabel(label: unknown, addressNumber: unknown, municipality: unknown): {
    street: string | null;
    neighborhood: string | null;
    referencePlaceName: string | null;
};
/**
 * Resolves a Brazilian state full name to its two-letter abbreviation (sigla).
 *
 * Returns `null` when the region is absent, not a string, or not found in
 * the known state map.
 *
 * @param region - State full name (e.g., `"São Paulo"`).
 * @returns Two-letter code (e.g., `"SP"`), or `null`.
 */
export declare function resolveStateCode(region: unknown): string | null;
/**
 * Normalizes a country string to the canonical Portuguese name `"Brasil"`.
 *
 * Any of `"BRA"`, `"BR"`, `"Brasil"`, or `"Brazil"` are recognized as Brazil
 * and normalized. All other non-empty strings are returned unchanged. An empty
 * or absent value defaults to `"Brasil"`.
 *
 * @param country - Raw country value from the provider response.
 * @returns Normalized country name.
 */
export declare function normalizeCountry(country: unknown): string;
/**
 * Maps a raw AWS reverse geocode response to a {@link GeoAddress}.
 *
 * @param rawData - Raw response object from the AWS Location Service endpoint.
 * @returns A provider-agnostic {@link GeoAddress}.
 */
export declare function toGeoAddress(rawData: AwsReverseGeocodeResponse): GeoAddress;
//# sourceMappingURL=AwsAddressMapper.d.ts.map
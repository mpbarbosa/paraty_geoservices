"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.isStreetLike = isStreetLike;
exports.parseLabel = parseLabel;
exports.resolveStateCode = resolveStateCode;
exports.normalizeCountry = normalizeCountry;
exports.toGeoAddress = toGeoAddress;
const BRAZIL_CODES = new Set(['BRA', 'BR', 'Brasil', 'Brazil']);
const BRAZIL_STATE_SIGLAS = new Map([
    ['Acre', 'AC'],
    ['Alagoas', 'AL'],
    ['Amapá', 'AP'],
    ['Amazonas', 'AM'],
    ['Bahia', 'BA'],
    ['Ceará', 'CE'],
    ['Distrito Federal', 'DF'],
    ['Espírito Santo', 'ES'],
    ['Goiás', 'GO'],
    ['Maranhão', 'MA'],
    ['Mato Grosso', 'MT'],
    ['Mato Grosso do Sul', 'MS'],
    ['Minas Gerais', 'MG'],
    ['Pará', 'PA'],
    ['Paraíba', 'PB'],
    ['Paraná', 'PR'],
    ['Pernambuco', 'PE'],
    ['Piauí', 'PI'],
    ['Rio de Janeiro', 'RJ'],
    ['Rio Grande do Norte', 'RN'],
    ['Rio Grande do Sul', 'RS'],
    ['Rondônia', 'RO'],
    ['Roraima', 'RR'],
    ['Santa Catarina', 'SC'],
    ['São Paulo', 'SP'],
    ['Sergipe', 'SE'],
    ['Tocantins', 'TO'],
]);
/** Postal code segment: "01016-000", "01016000" or the 5-digit prefix "03303". */
const POSTAL_CODE_RE = /^\d{5}(-?\d{3})?$/;
/**
 * Brazilian street-type words and common abbreviations (accent-free,
 * lower-case). A label segment starting with one of these is a street.
 */
const STREET_TYPES = [
    'rua', 'r', 'avenida', 'av', 'ave', 'alameda', 'al', 'travessa', 'tv', 'trav',
    'praca', 'pca', 'pc', 'largo', 'lgo', 'estrada', 'estr', 'est', 'rodovia', 'rod',
    'via', 'viela', 'viaduto', 'vd', 'ladeira', 'ld', 'beco', 'passagem', 'caminho',
    'marginal', 'ponte', 'acesso', 'servidao', 'quadra', 'setor', 'calcadao',
    'escadaria', 'elevado', 'tunel', 'contorno', 'retorno', 'boulevard', 'rotatoria',
    'trevo', 'esplanada', 'corredor', 'anel', 'complexo viario', 'parque linear',
];
const STREET_TYPE_RE = new RegExp(`^(?:${STREET_TYPES.map((t) => t.replace(/ /g, '\\s+')).join('|')})(?:\\.|\\s)`);
/** Highway codes such as "BR-116" or "SP 270". */
const HIGHWAY_CODE_RE = /^[a-z]{2}[-\s]?\d{2,3}\b/;
/** Trailing house number or interpolated range: "… 201", "… 625-659", "… 12A". */
const TRAILING_NUMBER_RE = /^(.*\S)\s+(\d+)[a-z]?(?:-(\d+)[a-z]?)?$/i;
function normalizeSegment(value) {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
}
/**
 * Whether a label segment reads as a street: it starts with a Brazilian
 * street type ("Rua", "Av.", "Praça", …) or is a highway code ("BR-116").
 *
 * @param segment - One comma-separated segment of an AWS label.
 * @returns `true` for a street, `false` for anything else (e.g. a place name).
 */
function isStreetLike(segment) {
    const normalized = normalizeSegment(segment);
    return STREET_TYPE_RE.test(`${normalized} `) || HIGHWAY_CODE_RE.test(normalized);
}
function hasHouseNumber(segment) {
    return TRAILING_NUMBER_RE.test(segment.trim());
}
/**
 * Strips the trailing house number, or an interpolated range that contains
 * it ("Rua X 625-659" for 625), from a street segment. Leaves street names
 * that end in a different number ("Rua 7") intact.
 */
function stripHouseNumber(segment, addressNumber) {
    if (!addressNumber) {
        return segment;
    }
    const match = segment.match(TRAILING_NUMBER_RE);
    if (!match) {
        return segment;
    }
    const [, street, low, high] = match;
    const number = parseInt(addressNumber, 10);
    const lowNumber = parseInt(low, 10);
    const contains = high === undefined
        ? low === addressNumber || lowNumber === number
        : Number.isFinite(number) && lowNumber <= number && number <= parseInt(high, 10);
    return contains ? street.trim() : segment;
}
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
function parseLabel(label, addressNumber, municipality) {
    const empty = { street: null, neighborhood: null, referencePlaceName: null };
    if (typeof label !== 'string' || label.trim().length === 0) {
        return empty;
    }
    const number = typeof addressNumber === 'string' && addressNumber.trim() ? addressNumber.trim() : undefined;
    const city = typeof municipality === 'string' && municipality.trim() ? normalizeSegment(municipality) : null;
    const segments = label.split(',').map((segment) => segment.trim()).filter(Boolean);
    // Peel the administrative tail: country, postal code and municipality.
    let cityFound = false;
    while (segments.length > 1) {
        const last = segments[segments.length - 1];
        const normalized = normalizeSegment(last);
        if (BRAZIL_CODES.has(last) || POSTAL_CODE_RE.test(last)) {
            segments.pop();
        }
        else if (city !== null && normalized === city) {
            cityFound = true;
            segments.pop();
        }
        else {
            break;
        }
    }
    const [first, second] = segments;
    const firstIsStreet = isStreetLike(first);
    const secondIsStreet = second !== undefined && (isStreetLike(second) || (!hasHouseNumber(first) && hasHouseNumber(second)));
    let referencePlaceName = null;
    let streetSegment = first;
    let rest;
    if (!firstIsStreet && secondIsStreet) {
        // "<Place>, <Street [number]>, <Neighborhood>"
        referencePlaceName = first;
        streetSegment = second;
        rest = segments.slice(2);
    }
    else if (segments.length === 2 && !number && !firstIsStreet && !hasHouseNumber(first)) {
        // "<Place>, <Neighborhood>": a place with no street.
        referencePlaceName = first;
        streetSegment = null;
        rest = segments.slice(1);
    }
    else {
        rest = segments.slice(1);
    }
    const street = streetSegment ? stripHouseNumber(streetSegment, number) || null : null;
    // With the municipality peeled off, the neighborhood is the last segment
    // left (after any complement); otherwise fall back to the first one.
    const candidate = rest.length === 0 ? null : cityFound ? rest[rest.length - 1] : rest[0];
    const neighborhood = candidate !== null && !POSTAL_CODE_RE.test(candidate) && normalizeSegment(candidate) !== city
        ? candidate
        : null;
    return { street, neighborhood, referencePlaceName };
}
/**
 * Resolves a Brazilian state full name to its two-letter abbreviation (sigla).
 *
 * Returns `null` when the region is absent, not a string, or not found in
 * the known state map.
 *
 * @param region - State full name (e.g., `"São Paulo"`).
 * @returns Two-letter code (e.g., `"SP"`), or `null`.
 */
function resolveStateCode(region) {
    if (typeof region !== 'string' || region.length === 0) {
        return null;
    }
    return BRAZIL_STATE_SIGLAS.get(region) ?? null;
}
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
function normalizeCountry(country) {
    if (typeof country !== 'string' || country.length === 0) {
        return 'Brasil';
    }
    return BRAZIL_CODES.has(country) ? 'Brasil' : country;
}
/**
 * Maps a raw AWS reverse geocode response to a {@link GeoAddress}.
 *
 * @param rawData - Raw response object from the AWS Location Service endpoint.
 * @returns A provider-agnostic {@link GeoAddress}.
 */
function toGeoAddress(rawData) {
    const address = rawData.address ?? {};
    const { street, neighborhood: labelNeighborhood, referencePlaceName } = parseLabel(address.label, address.addressNumber, address.municipality);
    return {
        street: typeof address.street === 'string' && address.street.trim()
            ? address.street
            : street,
        streetNumber: address.addressNumber ?? null,
        complement: null,
        neighborhood: typeof address.neighborhood === 'string'
            ? address.neighborhood
            : labelNeighborhood,
        city: typeof address.municipality === 'string' ? address.municipality : null,
        metropolitanRegion: null,
        state: typeof address.region === 'string' ? address.region : null,
        stateCode: resolveStateCode(address.region),
        postalCode: typeof address.postalCode === 'string' ? address.postalCode : null,
        country: normalizeCountry(address.country),
        referencePlace: referencePlaceName ? { name: referencePlaceName } : null,
    };
}
//# sourceMappingURL=AwsAddressMapper.js.map
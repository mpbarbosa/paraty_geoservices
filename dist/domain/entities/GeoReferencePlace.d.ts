/**
 * Point of interest a reverse-geocoded position resolved to.
 *
 * @module domain/entities/GeoReferencePlace
 * @since 1.7.0
 * @author Marcelo Pereira Barbosa
 */
/**
 * A named place (shop, restaurant, school, …) that a reverse geocoder matched
 * at the queried coordinates. It is NOT the street: providers such as AWS
 * Location put the place name before the street in their label, and it is
 * reported here instead of in {@link GeoAddress.street}.
 */
export interface GeoReferencePlace {
    /** Name of the place, e.g. "Bella Shoes". */
    name: string;
}
//# sourceMappingURL=GeoReferencePlace.d.ts.map
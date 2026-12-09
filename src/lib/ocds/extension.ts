// The OCDS extension DeshMap's releases use. Kept apart from ./validate.ts so that building a
// package (an API route) does not pull the 90 KB schema into the server bundle.

/** The Location extension, at the tag whose schema is vendored in ./schema/location-extension. */
export const LOCATION_EXTENSION_URL = 'https://raw.githubusercontent.com/open-contracting-extensions/ocds_location_extension/v1.1.5/extension.json';

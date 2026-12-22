// The guest build (REACT_APP_GUEST=1) is served by the API itself, so both share one public address.
// Every other build talks to the API on this computer.
export const IS_GUEST = process.env.REACT_APP_GUEST === "1";
export const API_ORIGINS = IS_GUEST ? [window.location.origin] : ["https://localhost:7007", "http://localhost:5006"];
export const API_ORIGIN = API_ORIGINS[0];

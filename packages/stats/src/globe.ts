export interface GlobeCoordinate {
  lat: number;
  lon: number;
}

export interface GlobeRotation {
  latitude: number;
  longitude: number;
}

export interface GlobeProjection {
  x: number;
  y: number;
  depth: number;
}

/** Projects a coordinate onto a unit orthographic globe centred on the supplied rotation. */
export function projectOrthographic(point: GlobeCoordinate, rotation: GlobeRotation): GlobeProjection {
  const lat = (point.lat * Math.PI) / 180;
  const lon = ((point.lon - rotation.longitude) * Math.PI) / 180;
  const centreLat = (rotation.latitude * Math.PI) / 180;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinCentre = Math.sin(centreLat);
  const cosCentre = Math.cos(centreLat);
  const cosLon = Math.cos(lon);

  return {
    x: cosLat * Math.sin(lon),
    y: cosCentre * sinLat - sinCentre * cosLat * cosLon,
    depth: sinCentre * sinLat + cosCentre * cosLat * cosLon,
  };
}

/** Samples the shortest great-circle route, including both endpoints. */
export function sampleGreatCircle(from: GlobeCoordinate, to: GlobeCoordinate, steps = 64): GlobeCoordinate[] {
  const count = Math.max(1, Math.floor(steps));
  const start = toVector(from);
  const end = toVector(to);
  const dot = Math.max(-1, Math.min(1, start.x * end.x + start.y * end.y + start.z * end.z));
  const angle = Math.acos(dot);

  if (angle < 1e-8) return [{ ...from }, { ...to }];

  const sinAngle = Math.sin(angle);
  return Array.from({ length: count + 1 }, (_, index) => {
    const fraction = index / count;
    const a = Math.sin((1 - fraction) * angle) / sinAngle;
    const b = Math.sin(fraction * angle) / sinAngle;
    const x = a * start.x + b * end.x;
    const y = a * start.y + b * end.y;
    const z = a * start.z + b * end.z;
    return {
      lat: (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI,
      lon: (Math.atan2(y, x) * 180) / Math.PI,
    };
  });
}

function toVector(point: GlobeCoordinate): { x: number; y: number; z: number } {
  const lat = (point.lat * Math.PI) / 180;
  const lon = (point.lon * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return { x: cosLat * Math.cos(lon), y: cosLat * Math.sin(lon), z: Math.sin(lat) };
}

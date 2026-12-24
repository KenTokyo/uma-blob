import * as THREE from 'three';

const center = new THREE.Vector3();
const corner = new THREE.Vector3();
const inverse = new THREE.Quaternion();

/** Quadratische Blob-Bilder: sichtbare Silhouette (echter, verformter Körper + Anbauteile) mittig, alle acht Box-Ecken innerhalb von ±0,82 NDC. */
export function frameBlob(camera: THREE.PerspectiveCamera, box: THREE.Box3, direction: THREE.Vector3, minDistance = 0) {
  if (!box.isEmpty()) box.getCenter(center);
  else center.set(0, 0.8, 0);

  camera.position.copy(direction).normalize();
  camera.lookAt(0, 0, 0);
  inverse.copy(camera.quaternion).invert();
  let distance = minDistance;
  if (box.isEmpty()) distance = Math.max(distance, 7.6);
  else {
    const slope = 0.82 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const { min, max } = box;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
        .sub(center).applyQuaternion(inverse);
      // Die Tiefe jeder Ecke im Kameraraum beträgt Abstand minus corner.z.
      const extent = Math.max(Math.abs(corner.x), Math.abs(corner.y));
      distance = Math.max(distance, corner.z + Math.max(camera.near, extent / slope));
    }
  }
  camera.position.multiplyScalar(distance).add(center);
  camera.updateMatrixWorld();
  return distance;
}

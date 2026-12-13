import * as THREE from 'three';

const smooth = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1);
const pitch = new THREE.Vector3(1, 0, 0);
const turn = new THREE.Quaternion();
export const REST_SECONDS = 5;

/** Gebruik de ruststand van Teuns skelet, vóór de loopclip begint. */
export function sittingPose(model: THREE.Object3D) {
  const joints = new Map<string, THREE.Object3D>();
  const resets: (() => void)[] = [];
  model.traverse(bone => {
    if (!(bone as THREE.Bone).isBone) return;
    const q = bone.quaternion.clone();
    const p = bone.position.clone();
    joints.set(bone.name.replace('.', ''), bone);
    resets.push(() => {
      bone.position.copy(p);
      bone.quaternion.copy(q);
    });
  });
  const scale = model.getObjectByName('Bekken')?.getWorldScale(new THREE.Vector3()) ?? new THREE.Vector3(1, 1, 1);
  return (time: number, height: number) => {
    const bend = smooth(Math.min(time, REST_SECONDS - time) / 0.85);
    for (const reset of resets) reset();
    const hips = joints.get('Bekken');
    if (!hips) return;
    // De voeten blijven op hun plek terwijl het bekken achteruit zakt.
    const seated = height / scale.y + 0.012;
    const thigh = Math.acos(1 - bend * (hips.position.y - seated) / 0.045);
    hips.position.y = THREE.MathUtils.lerp(hips.position.y, seated, bend);
    hips.position.z -= Math.sin(thigh) * 0.045;
    function tilt(name: string, angle: number) {
      joints.get(name)?.quaternion.multiply(turn.setFromAxisAngle(pitch, angle));
    }
    const lean = 0.38 * Math.sin(Math.PI * bend) + bend * (0.12 + 0.018 * Math.sin(time * 3));
    tilt('Borst', lean);
    tilt('Hoofd', -lean * 0.55);
    for (const side of ['L', 'R']) {
      tilt('Dij' + side, -thigh);
      tilt('Scheen' + side, thigh);
      tilt('Bovenarm' + side, -0.42 * bend - lean);
      tilt('Onderarm' + side, -0.64 * bend);
    }
  };
}

import * as T from 'three';
import type { Person } from '../core/needs';
import { loaf } from './baking';
import { fishModel } from './fishing';

const smooth = T.MathUtils.smoothstep;

// De klok registreert het eten. De handen blijven vrij tot de bewoner weer zit.
export function mealPose(model: T.Object3D) {
  const rig = new T.Group(), fish = fishModel(), bread = loaf();
  rig.add(fish, bread);
  rig.visible = false;
  const arm = model.getObjectByName('BovenarmR')!;
  const elbow = model.getObjectByName('OnderarmR')!;
  const hand = model.getObjectByName('HandR')!;
  const head = model.getObjectByName('Hoofd')!;
  const grip = new T.Vector3();
  let previous: number | undefined, time = 0;
  let meal: Person['lastMeal'];

  function update(person?: Person) {
    rig.visible = false;
    const count = person?.meals ?? 0;
    if (previous !== undefined && count !== previous) {
      meal = count > previous ? person?.lastMeal : undefined;
      time = 0;
    }
    previous = person ? count : undefined;
  }

  function eat(dt: number) {
    if (!meal) return false;
    time += dt;
    if (time >= 3.8) {
      meal = undefined;
      return false;
    }
    const t = time % 1.9;
    const lift = smooth(t, .12, .8) - smooth(t, 1.06, 1.74);
    const bite = smooth(t, .75, .92) - smooth(t, 1, 1.33);
    arm.rotateX(-.37 - .35 * lift);
    arm.rotateZ(-.32 * lift);
    elbow.rotateX(-.35 - .89 * lift);
    head.rotateX(.13 * lift + .12 * bite);
    head.rotateY(-.21 * lift);
    rig.visible = true;
    fish.visible = meal === 'vis';
    bread.visible = !fish.visible;
    const portion = fish.visible ? fish : bread;
    portion.position.copy(rig.worldToLocal(hand.getWorldPosition(grip)));
    portion.position.y += .013 - .007 * lift;
    portion.rotation.set(0, -.45 * lift, -.05 * lift);
    portion.scale.setScalar(.7 * smooth(time, 0, .28) *
      (1 - .34 * smooth(time, .98, 1.25) - .66 * smooth(time, 2.88, 3.24)));
    return true;
  }
  return { rig, update, eat };
}

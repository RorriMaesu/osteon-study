// Source coordinates on OpenStax 2e Fig. 7.16, the right orbit from the front.
export const orbitalBones = [
  {name:'Frontal bone', point:[505,118], role:'The orbital plate of the frontal bone forms most of the roof.'},
  {name:'Zygomatic bone', point:[402,249], role:'The zygomatic bone forms the lateral rim, part of the lateral wall and part of the floor.'},
  {name:'Sphenoid bone', point:[509,205], role:'The greater wing contributes to the deep lateral wall. The lesser wing contributes to the posterior roof.'},
  {name:'Maxilla', point:[546,258], role:'The orbital surface of the maxilla forms most of the floor above the maxillary sinus.'},
  {name:'Ethmoid bone', point:[615,202], detail:true, role:'The thin orbital plate of the ethmoid forms most of the medial wall.'},
  {name:'Lacrimal bone', point:[633,189], detail:true, role:'The lacrimal bone lies anterior to the ethmoid in the medial wall, near the lacrimal sac.'},
  {name:'Palatine bone', point:[589,234], detail:true, role:'The small orbital process of the palatine bone contributes to the posterior floor.'},
];

const makePlate=(crop,title,bones)=>({
  image:'lm7-orbit',size:[965,457],crop,title,reference:'7.2',figure:'7.16',
  points:bones.map(bone=>[bone.name,...bone.point])
});
export const orbitalBonePlates={
  'orbit-walls':makePlate([328,62,338,243],'Right orbit, anterior view',orbitalBones),
  'orbit-deep-wall':makePlate([569,148,90,107],'Right orbit, medial wall and posterior floor detail',orbitalBones.filter(b=>b.detail)),
};

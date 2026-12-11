export const coreFields = [
  ['height_cm', 'Altura', 'cm', 'Altura medida sem calçados', 100, 250],
  ['age_years', 'Idade', 'anos', 'Idade completa na avaliação', 18, 120],
  ['neck_cm', 'Pescoço', 'cm', 'Logo abaixo da laringe', 10, 100],
  ['waist_natural_cm', 'Cintura natural', 'cm', 'Região mais estreita do tronco', 20, 250],
  ['abdomen_navel_cm', 'Abdômen', 'cm', 'Na altura do umbigo', 20, 250],
  ['waist_iliac_cm', 'Cintura ilíaca', 'cm', 'Na altura da borda superior da crista ilíaca', 20, 250],
  ['hip_cm', 'Quadril', 'cm', 'Maior circunferência dos glúteos', 20, 250],
] as const;

export const extraFields = [
  ['shoulders_cm', 'Ombros', 'cm', 'Perímetro na maior largura', 20, 250],
  ['chest_cm', 'Tórax', 'cm', 'Plano horizontal, respiração normal', 20, 250],
] as const;

export const limbs = [
  ['arm_relaxed', 'Braço relaxado'], ['arm_flexed', 'Braço contraído'],
  ['forearm', 'Antebraço'], ['thigh', 'Coxa'], ['calf', 'Panturrilha'],
] as const;

export const bilateralFields = limbs.flatMap(([name]) => [
  [name + '_right_cm', 1, 250], [name + '_left_cm', 1, 250],
] as const);

export const ADMIN_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]
export const ADMIN_STANDARD_EASE: [number, number, number, number] = [0.4, 0, 0.2, 1]
export const ADMIN_EXIT_EASE: [number, number, number, number] = [0.4, 0, 1, 1]

export const ADMIN_SPRING = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 30,
  mass: 0.8,
}

export const ADMIN_DRAWER_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 32,
  mass: 0.8,
}

export const ADMIN_DROPDOWN_VARIANTS = {
  hidden: { opacity: 0, scale: 0.98, y: -4 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    y: -4,
    transition: { duration: 0.12, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
}

export const ADMIN_PAGE_VARIANTS = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.38,
      ease: ADMIN_EASE,
    },
  },
}

export const ADMIN_CARD_STAGGER_DELAY = 0.055
export const ADMIN_TAP_SCALE = 0.98

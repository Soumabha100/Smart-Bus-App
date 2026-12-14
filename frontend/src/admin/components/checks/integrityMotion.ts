import type { Variants } from 'framer-motion'
import {
  ADMIN_DRAWER_SPRING,
  ADMIN_DROPDOWN_VARIANTS,
  ADMIN_EASE,
  ADMIN_EXIT_EASE,
  ADMIN_STANDARD_EASE,
  ADMIN_TAP_SCALE,
} from '../adminMotionConfig'

export const INTEGRITY_EASE = ADMIN_EASE
export const INTEGRITY_STANDARD_EASE = ADMIN_STANDARD_EASE
export const INTEGRITY_EXIT_EASE = ADMIN_EXIT_EASE
export const INTEGRITY_SPRING = ADMIN_DRAWER_SPRING
export const INTEGRITY_DROPDOWN_VARIANTS = ADMIN_DROPDOWN_VARIANTS
export const INTEGRITY_TAP_SCALE = ADMIN_TAP_SCALE

export const INTEGRITY_PAGE_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.32, ease: ADMIN_EASE },
  },
}

export const INTEGRITY_CARD_STAGGER = 0.045

export const INTEGRITY_ACCORDION_VARIANTS: Variants = {
  collapsed: {
    height: 0,
    opacity: 0,
    transition: { duration: 0.22, ease: ADMIN_STANDARD_EASE },
  },
  expanded: {
    height: 'auto',
    opacity: 1,
    transition: { duration: 0.26, ease: ADMIN_EASE },
  },
}

export const INTEGRITY_BACKDROP_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.2, ease: ADMIN_STANDARD_EASE } },
  exit: { opacity: 0, transition: { duration: 0.18, ease: ADMIN_EXIT_EASE } },
}

export const INTEGRITY_MODAL_VARIANTS: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 14 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: ADMIN_DRAWER_SPRING,
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    y: 8,
    transition: { duration: 0.18, ease: ADMIN_EXIT_EASE },
  },
}

export const INTEGRITY_STEP_VARIANTS: Variants = {
  hidden: { opacity: 0, x: 10 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.22, ease: ADMIN_EASE },
  },
  exit: {
    opacity: 0,
    x: -10,
    transition: { duration: 0.16, ease: ADMIN_EXIT_EASE },
  },
}

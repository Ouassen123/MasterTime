/**
 * Point d'entrée du bundle `server/admin-ops.mjs` (esbuild) : opérations
 * admin exécutées par le serveur web pour l'app mobile, avec EXACTEMENT
 * la même logique (gardes de conflit, historique, avis FR/AR) que le
 * desktop. Voir scripts/build-server-ops.mjs.
 */
export {
  approvePortalRequest,
  createAccountsForAllProfessors,
  createPortalAccount,
  createPortalAnnouncement,
  deletePortalAnnouncement,
  listPortalAccounts,
  listPortalAnnouncements,
  listPortalRequests,
  rejectPortalRequest,
  resetPortalPassword,
  resetPortalPasswordToDefault,
  setAnnouncementActive,
  setPortalAccountActive,
  updatePortalAnnouncement,
} from './web-portal.service';
export {
  addProfessorNote,
  createProfessorPortal,
  getProfessorPortal,
  getSiteSettings,
  listDevices,
  listProfessorNotes,
  listProfessorsBrief,
  notifyProfessor,
  updateProfessorPortal,
  updateSiteSettings,
} from './admin-mobile.service';
export {
  adminSessionCreate,
  adminSessionDelete,
  adminSessionMove,
  adminSessionStatus,
} from './session-admin.service';
export { exportSnapshot } from './sync.service';

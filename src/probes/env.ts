/** The startup line every log begins with. */
import {BUILD_INFO} from '../buildInfo';

/** The SDK can't report the firmware version; this is what the owner told us. */
export const FIRMWARE_USER_REPORTED = 'Chauvet 3.31.45 (user-reported)';

export function startupLine(sdkVersion: string): string {
  return `Supernote Puzzles v${BUILD_INFO.versionName} (versionCode ${BUILD_INFO.versionCode}, ${BUILD_INFO.gitSha}, built ${BUILD_INFO.builtAt}) · sn-plugin-lib ${sdkVersion} · firmware ${FIRMWARE_USER_REPORTED}`;
}

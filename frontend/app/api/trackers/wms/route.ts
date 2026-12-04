import {guardTrackerRequest,noStore} from '../../../../../backend/trackers/guard';
import {flatRoute} from '../../../../../backend/trackers/flat-repository';
import {wmsRepository} from '../../../../../backend/trackers/wms/repository';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const handle=flatRoute(wmsRepository,guardTrackerRequest,noStore);
export {handle as GET,handle as POST,handle as PATCH,handle as PUT,handle as DELETE};

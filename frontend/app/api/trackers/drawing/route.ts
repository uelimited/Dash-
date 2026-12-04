import {guardTrackerRequest,noStore} from '../../../../../backend/trackers/guard';
import {flatRoute} from '../../../../../backend/trackers/flat-repository';
import {drawingRepository} from '../../../../../backend/trackers/drawing/repository';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const handle=flatRoute(drawingRepository,guardTrackerRequest,noStore);
export {handle as GET,handle as POST,handle as PATCH,handle as PUT,handle as DELETE};

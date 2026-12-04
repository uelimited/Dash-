import {flatRepository} from '../flat-repository';
import {WMS_FIELDS,WMS_LEGACY_STATUSES} from '../../../frontend/trackers/wms/schema';

export const wmsRepository=flatRepository({table:'tracker_wms_items',fields:WMS_FIELDS,noun:'method statement',tracker:'WMS tracker',docKey:'documentNo',
  legacy:{status:WMS_LEGACY_STATUSES,reviewStatus:WMS_LEGACY_STATUSES}});

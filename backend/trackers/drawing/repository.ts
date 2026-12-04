import {flatRepository} from '../flat-repository';
import {DRAWING_FIELDS} from '../../../frontend/trackers/drawing/schema';

export const drawingRepository=flatRepository({table:'tracker_drawing_items',fields:DRAWING_FIELDS,noun:'drawing',tracker:'Drawing tracker',docKey:'title'});

// The one fact about the brush that more than one file needs to know.
//
// A flat nib is three times as tall as it is wide, and that ratio is used
// wherever the nib is drawn: the nib the page shows under the pointer, the
// swept outline a stroke leaves, the sample in the brush's sheet, and the
// ink laid over the piece of a page a dig shows. If they disagreed the user
// would be shown one shape and handed another.
export const STRIP_RATIO = 3;

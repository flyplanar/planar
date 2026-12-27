#import <ExpoModulesCore/EXTaskServiceInterface.h>

/// The task service of expo-task-manager, which it does not expose to other modules.
@interface PlanarTaskService : NSObject
+ (nullable id<EXTaskServiceInterface>)shared;
@end

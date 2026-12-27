#import "PlanarTaskService.h"

@implementation PlanarTaskService

+ (nullable id<EXTaskServiceInterface>)shared {
  Class taskServiceClass = NSClassFromString(@"EXTaskService");
  if (![taskServiceClass respondsToSelector:@selector(shared)]) {
    return nil;
  }
  id instance = [taskServiceClass performSelector:@selector(shared)];
  return [instance conformsToProtocol:@protocol(EXTaskServiceInterface)] ? instance : nil;
}

@end

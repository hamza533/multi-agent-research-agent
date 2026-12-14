import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setChromiumOpenGlRenderer('swangle');
Config.setConcurrency(4);
// limited-range BT.709 so players don't show the film washed out (default tagged yuvj420p/bt470bg)
Config.setPixelFormat('yuv420p');
Config.setColorSpace('bt709');

import React from 'react';
import DeviceIcon from '../../assets/icons/device.svg';
import GooglePhotosIcon from '../../assets/icons/google-photos.svg';
import ICloudIcon from '../../assets/icons/icloud.svg';
import NasIcon from '../../assets/icons/nas.svg';

const SERVICE_ICONS = {
  GOOGLE_PHOTOS: GooglePhotosIcon,
  ICLOUD_PHOTOS: ICloudIcon,
  NAS: NasIcon,
  DEVICE: DeviceIcon,
};

const ServiceGlyph = React.memo(({ serviceType, size = 20, color }) => {
  const Icon = SERVICE_ICONS[serviceType] || DeviceIcon;
  return <Icon width={size} height={size} color={color} />;
});

export default ServiceGlyph;


import React from 'react';
import { TrustSphereLogo, TrustSphereShieldIcon } from './TrustSphereLogo';

interface SafeCircleLogoProps {
  size?: number;
  className?: string;
}

export const SafeCircleLogo: React.FC<SafeCircleLogoProps> = ({
  size = 36,
  className = '',
}) => {
  return <TrustSphereShieldIcon size={size} className={className} />;
};

export { TrustSphereLogo, TrustSphereShieldIcon };

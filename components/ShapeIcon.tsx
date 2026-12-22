'use client';

import { Box, Circle, Cone, Cylinder, FileBox, Image as ImageIcon, Shapes, Square, Type } from 'lucide-react';
import { SceneObjectType } from '@/types/scene';

interface ShapeIconProps {
  type: SceneObjectType;
  className?: string;
}

export function ShapeIcon({ type, className = 'w-5 h-5' }: ShapeIconProps) {
  switch (type) {
    case 'cube':
      return <Box className={className} />;
    case 'sphere':
      return <Circle className={className} />;
    case 'cylinder':
      return <Cylinder className={className} />;
    case 'cone':
      return <Cone className={className} />;
    case 'plane':
      return <Square className={className} />;
    case 'text':
      return <Type className={className} />;
    case 'svg':
      return <Shapes className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    case 'glb':
      return <FileBox className={className} />;
  }
}

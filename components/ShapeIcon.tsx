'use client';

import {
  Box,
  Building2,
  Castle,
  Circle,
  Cone,
  Cylinder,
  Donut,
  Fence,
  FileBox,
  Image as ImageIcon,
  Layers,
  Mountain,
  Pill,
  Route,
  Shapes,
  Square,
  SquareRoundCorner,
  Spline,
  Trees,
  TriangleRight,
  Type,
  Waves,
} from 'lucide-react';
import { SceneObjectType } from '@/types/scene';

interface ShapeIconProps {
  type: SceneObjectType;
  className?: string;
}

export function ShapeIcon({ type, className = 'w-5 h-5' }: ShapeIconProps) {
  switch (type) {
    case 'cube':
      return <Box className={className} />;
    case 'roundedBox':
      return <SquareRoundCorner className={className} />;
    case 'sphere':
      return <Circle className={className} />;
    case 'cylinder':
      return <Cylinder className={className} />;
    case 'cone':
      return <Cone className={className} />;
    case 'capsule':
      return <Pill className={className} />;
    case 'torus':
      return <Donut className={className} />;
    case 'wedge':
      return <TriangleRight className={className} />;
    case 'tube':
      return <Spline className={className} />;
    case 'foliage':
      return <Trees className={className} />;
    case 'rock':
      return <Mountain className={className} />;
    case 'plane':
      return <Square className={className} />;
    case 'ground':
      return <Layers className={className} />;
    case 'water':
      return <Waves className={className} />;
    case 'text':
      return <Type className={className} />;
    case 'svg':
      return <Shapes className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    case 'glb':
      return <FileBox className={className} />;
    case 'tree':
      return <Trees className={className} />;
    case 'nature':
      return <Mountain className={className} />;
    case 'building':
      return <Building2 className={className} />;
    case 'castle':
      return <Castle className={className} />;
    case 'bridge':
      return <Spline className={className} />;
    case 'road':
      return <Route className={className} />;
    case 'fence':
      return <Fence className={className} />;
  }
}

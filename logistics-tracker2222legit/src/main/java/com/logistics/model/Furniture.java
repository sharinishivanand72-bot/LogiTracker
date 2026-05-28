package com.logistics.model;

public class Furniture extends DryGoods {
    private boolean requiresAssembly;

    public Furniture(String sku, double weight, boolean requiresAssembly) {
        super(sku, weight);
        this.requiresAssembly = requiresAssembly;
    }

    public boolean requiresAssembly() { return requiresAssembly; }
}
